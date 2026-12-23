import { z } from 'zod';
import { ReceiptRejectedError } from '../errors/receipt-rejected.error.js';
import { transformFrenchVatRateToPennylaneVatRate } from '../../pennylane/index.js';
import { addDays, parseDay, toCents } from '../../utils/index.js';
import type { ExtractedVatLine, Extraction } from './extraction.js';

/**
 * The formats of a supplier's identifiers, normalized: imposed on the AI by
 * the schema below, and applied to the company's suppliers before comparing
 * them (ReceiptReaderService).
 */
/** An intra-EU VAT number: country code, then 2 to 13 characters. */
export const VAT_NUMBER_FORMAT = /^[A-Z]{2}[0-9A-Z]{2,13}$/;
/** A French SIREN: 9 digits. */
export const SIREN_FORMAT = /^\d{9}$/;

/**
 * What the AI answers for a document: the facts printed on it, not decisions.
 * Kept apart from Extraction on purpose: this shape guides the model (amounts
 * in currency units, nullable fields so it can say "not readable" instead of
 * guessing), Extraction is what is kept, in cents. `toExtraction` checks
 * every rule and converts it.
 *
 * A flat object at the root: some providers handle a union poorly in
 * structured output.
 */
export const receiptReadingSchema = z.object({
  documentKind: z
    .enum(['receipt', 'invoice', 'credit_note', 'not_a_receipt', 'unreadable'])
    .describe(
      'receipt or invoice: a purchase. credit_note: a refund, credit note or negative total. ' +
        'not_a_receipt: any other document or picture. unreadable: a receipt whose key fields cannot be read.',
    ),
  receiptCount: z
    .number()
    .int()
    .describe(
      'Number of distinct receipts or invoices visible in the document.',
    ),
  supplierName: z
    .string()
    .nullable()
    .describe(
      'Name of the merchant or company that issued the document, as printed. Not the customer.',
    ),
  // normalized by the AI: the format is imposed by the pattern; an answer in
  // another format drops the identifier, not the receipt
  supplierVatNumber: z
    .string()
    .regex(VAT_NUMBER_FORMAT)
    .nullable()
    .catch(null)
    .describe(
      "The supplier's intra-EU VAT number, without spaces, dots or dashes, in upper case (e.g. FR40123456789, GB745360068). Not the customer's. null when none is printed or it cannot be read.",
    ),
  supplierRegistrationNumber: z
    .string()
    .regex(SIREN_FORMAT)
    .nullable()
    .catch(null)
    .describe(
      "The supplier's French SIREN: 9 digits, without spaces. When a SIRET (14 digits) is printed, its first 9 digits; when only a French VAT number is printed (FR, 2 characters, then 9 digits), those 9 digits. Not the customer's. null otherwise.",
    ),
  matchedSupplierId: z
    .number()
    .int()
    .nullable()
    .describe(
      'The id of the known supplier that issued the document, from the list sent with it. null when none of them did, or when no list is sent.',
    ),
  issuedOn: z.string().nullable().describe('Issue date, formatted YYYY-MM-DD.'),
  dueOn: z
    .string()
    .nullable()
    .describe(
      'Payment due date (échéance, date limite de paiement), formatted YYYY-MM-DD. null when none is printed.',
    ),
  paymentTermDays: z
    .number()
    .int()
    .nullable()
    .catch(null)
    .describe(
      'Payment terms in days, as printed (30 for "payable à 30 jours" or "30 jours fin de mois"). null when none is printed, or when the document says it is paid.',
    ),
  totalAmount: z
    .number()
    .nullable()
    .describe('Total paid, VAT included, in currency units (12.50, not 1250).'),
  vatAmount: z
    .number()
    .nullable()
    .describe(
      'Total VAT, in currency units. 0 when the document states no VAT.',
    ),
  vatLines: z
    .array(
      z.object({
        rate: z
          .number()
          .describe(
            'The VAT rate, in percent (20 for 20%, 5.5 for 5.5%, 0 for an exempt line: EXO, exonéré).',
          ),
        netAmount: z
          .number()
          .nullable()
          .describe(
            'The amount before VAT taxed at this rate (base HT), in currency units, negative when printed negative (a discount). null when not printed.',
          ),
        vatAmount: z
          .number()
          .nullable()
          .describe(
            'The VAT at this rate, in currency units. null when not printed.',
          ),
        grossAmount: z
          .number()
          .nullable()
          .describe(
            'The amount VAT included at this rate (TTC), in currency units, negative when printed negative. null when not printed.',
          ),
      }),
    )
    .describe(
      'One entry per VAT rate printed, with its amounts from the VAT breakdown, an exempt line (EXO, 0%) and a negative line (a discount) included. When a single rate applies to the whole document and no breakdown is printed, its amount VAT included is the total and its VAT the total VAT. Empty when no rate is printed.',
    ),
  currency: z
    .string()
    .nullable()
    .describe('ISO 4217 code of the amounts, e.g. EUR for €.'),
});

export type ReceiptReading = z.infer<typeof receiptReadingSchema>;

const ISO_CURRENCY = /^[A-Z]{3}$/;

/** A receipt dated tomorrow can be a time zone difference, not further. */
const FUTURE_TOLERANCE_DAYS = 1;
/**
 * French law caps payment terms at 60 days: a due date further away is a
 * misreading.
 */
const MAX_PAYMENT_TERM_DAYS = 90;
/**
 * The VAT of a line may differ from its base × rate by rounding (VAT
 * computed per item, then added up): 2 cents, or 2% of the VAT. A larger
 * gap is a misreading (a base read in the VAT included column: 10 to 20%
 * off).
 */
const VAT_TOLERANCE_CENTS = 2;
const VAT_TOLERANCE_RATIO = 0.02;

/**
 * Checks the AI answer, then converts it into an Extraction. Throws a
 * ReceiptRejectedError when the document cannot become a ticket (not a
 * receipt, a credit note, several receipts, no French VAT rate, several
 * rates without the VAT of each (a line may be negative, a discount: the
 * total may not), a field missing or not readable, a zero
 * total, a VAT above the total, a date in the future), with its code: never
 * the document's data.
 *
 * The supplier is the one printed (`pennylaneId: null`): ReceiptReaderService
 * replaces it with the company's own when it exists.
 */
export function toExtraction(reading: ReceiptReading): Extraction {
  switch (reading.documentKind) {
    case 'receipt':
    case 'invoice':
      break;
    case 'credit_note':
      throw new ReceiptRejectedError('RECEIPT_CREDIT_NOTE');
    case 'not_a_receipt':
      throw new ReceiptRejectedError('RECEIPT_NOT_A_RECEIPT');
    case 'unreadable':
      throw new ReceiptRejectedError('RECEIPT_UNREADABLE');
  }
  if (reading.receiptCount > 1) {
    throw new ReceiptRejectedError('RECEIPT_SEVERAL_RECEIPTS');
  }
  // a receipt in which the model sees no receipt: a contradiction, not data
  if (reading.receiptCount < 1) {
    throw new ReceiptRejectedError('RECEIPT_UNREADABLE');
  }
  // French rates only (decision 016): another rate, or none printed, would
  // make an invoice the accountant must complete in Pennylane
  if (reading.vatLines.length === 0) {
    throw new ReceiptRejectedError('RECEIPT_NO_VAT_RATE');
  }
  const printedLines = reading.vatLines.map(toPrintedVatLine);
  if (
    printedLines.some(
      (line) => !transformFrenchVatRateToPennylaneVatRate(line.rateBasisPoints),
    )
  ) {
    throw new ReceiptRejectedError('RECEIPT_FOREIGN_VAT_RATE');
  }

  const supplierName = reading.supplierName?.trim();
  if (!supplierName) throw new ReceiptRejectedError('RECEIPT_MISSING_SUPPLIER');
  if (reading.totalAmount === null) {
    throw new ReceiptRejectedError('RECEIPT_MISSING_TOTAL');
  }
  const totalCents = toCents(reading.totalAmount);
  // the total VAT printed, else the VAT of every rate added up
  const linesVatCents = printedLines.map((line) => line.vatCents);
  const vatCents =
    reading.vatAmount !== null
      ? toCents(reading.vatAmount)
      : linesVatCents.every((cents) => cents !== null)
        ? sum(linesVatCents)
        : null;
  if (vatCents === null) {
    throw new ReceiptRejectedError('RECEIPT_MISSING_VAT');
  }
  if (totalCents < 0 || vatCents < 0) {
    throw new ReceiptRejectedError('RECEIPT_CREDIT_NOTE');
  }
  if (totalCents === 0) {
    throw new ReceiptRejectedError('RECEIPT_ZERO_TOTAL');
  }
  if (vatCents > totalCents) {
    throw new ReceiptRejectedError('RECEIPT_VAT_ABOVE_TOTAL');
  }
  const vatLines = toVatLines(printedLines, totalCents, vatCents);
  const issuedOn = parseDay(reading.issuedOn);
  if (!issuedOn) throw new ReceiptRejectedError('RECEIPT_MISSING_DATE');
  if (issuedOn > addDays(new Date(), FUTURE_TOLERANCE_DAYS)) {
    throw new ReceiptRejectedError('RECEIPT_FUTURE_DATE');
  }
  const currency = reading.currency?.trim().toUpperCase() ?? '';
  if (!ISO_CURRENCY.test(currency)) {
    throw new ReceiptRejectedError('RECEIPT_MISSING_CURRENCY');
  }

  // When it is to be paid: the due date printed, else the issue date plus
  // the payment terms printed, else the issue date (a receipt is paid when
  // issued). A due date before the issue date, or too far after it, is a
  // misreading: dropped, not the receipt
  const latestDueOn = addDays(issuedOn, MAX_PAYMENT_TERM_DAYS);
  const dueOnCandidates = [
    parseDay(reading.dueOn),
    reading.paymentTermDays === null
      ? null
      : addDays(issuedOn, reading.paymentTermDays),
  ];
  const dueOn =
    dueOnCandidates.find(
      (date) => date !== null && date >= issuedOn && date <= latestDueOn,
    ) ?? issuedOn;

  return {
    supplier: {
      pennylaneId: null,
      name: supplierName,
      vatNumber: reading.supplierVatNumber,
      registrationNumber: reading.supplierRegistrationNumber,
    },
    issuedOn,
    dueOn,
    totalCents,
    vatCents,
    vatLines,
    currency,
  };
}

/** A rate printed, with its amounts in cents, `null` when not printed. */
type PrintedVatLine = {
  rateBasisPoints: number;
  netCents: number | null;
  vatCents: number | null;
  grossCents: number | null;
};

/**
 * 5.5 → 550, amounts in cents. An exempt line (0%) has no VAT: none is
 * printed for it (an empty cell next to EXO).
 */
function toPrintedVatLine(
  line: ReceiptReading['vatLines'][number],
): PrintedVatLine {
  const cents = (units: number | null) =>
    units === null ? null : toCents(units);
  const rateBasisPoints = Math.round(line.rate * 100);
  const vatCents = cents(line.vatAmount);
  return {
    rateBasisPoints,
    netCents: cents(line.netAmount),
    vatCents: vatCents === null && rateBasisPoints === 0 ? 0 : vatCents,
    grossCents: cents(line.grossAmount),
  };
}

/**
 * The lines of the invoice, as read, one rate or several, a rate printed
 * twice kept twice: each needs its VAT and its base (printed, or its
 * amount VAT included minus its VAT), its VAT matching base × rate, and the
 * lines adding up to the totals within a cent per line (rounding), that
 * cent going to the largest line so they add up exactly.
 */
function toVatLines(
  printedLines: PrintedVatLine[],
  totalCents: number,
  vatCents: number,
): ExtractedVatLine[] {
  const lines = printedLines.map((line) => {
    const lineVatCents = line.vatCents;
    const netCents =
      line.netCents ??
      (line.grossCents === null || lineVatCents === null
        ? null
        : line.grossCents - lineVatCents);
    if (lineVatCents === null || netCents === null) {
      throw new ReceiptRejectedError('RECEIPT_VAT_BREAKDOWN_UNREADABLE');
    }
    const expectedVatCents = (netCents * line.rateBasisPoints) / 10_000;
    if (
      Math.abs(lineVatCents - expectedVatCents) >
      Math.max(
        VAT_TOLERANCE_CENTS,
        Math.abs(expectedVatCents) * VAT_TOLERANCE_RATIO,
      )
    ) {
      throw new ReceiptRejectedError('RECEIPT_VAT_BREAKDOWN_UNREADABLE');
    }
    return {
      rateBasisPoints: line.rateBasisPoints,
      netCents,
      vatCents: lineVatCents,
    };
  });

  const vatGap = vatCents - sum(lines.map((line) => line.vatCents));
  const netGap =
    totalCents - vatCents - sum(lines.map((line) => line.netCents));
  if (Math.abs(vatGap) > lines.length || Math.abs(netGap) > lines.length) {
    throw new ReceiptRejectedError('RECEIPT_VAT_BREAKDOWN_UNREADABLE');
  }
  const largest = lines.reduce((a, b) => (b.netCents > a.netCents ? b : a));
  return lines.map((line) =>
    line === largest
      ? {
          ...line,
          netCents: line.netCents + netGap,
          vatCents: line.vatCents + vatGap,
        }
      : line,
  );
}

function sum(values: readonly (number | null)[]): number {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}
