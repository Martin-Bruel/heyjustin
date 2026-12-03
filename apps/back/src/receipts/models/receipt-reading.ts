import { z } from 'zod';
import { ReceiptRejectedError } from '../errors/receipt-rejected.error.js';
import { transformFrenchVatRateToPennylaneVatRate } from '../../pennylane/index.js';
import { addDays, parseDay, toCents } from '../../utils/index.js';
import type { Extraction } from './extraction.js';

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
  vatRates: z
    .array(z.number())
    .describe(
      'Every distinct VAT rate printed, in percent (20 for 20%). Empty when none is printed.',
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
 * Checks the AI answer, then converts it into an Extraction. Throws a
 * ReceiptRejectedError when the document cannot become a ticket (not a
 * receipt, a credit note, several receipts or VAT rates, no French VAT rate,
 * a field missing or not readable, a zero total, a VAT above the total, a
 * date in the future); the reason never contains the document's data.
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
      throw new ReceiptRejectedError(
        'credit notes and refunds are not supported',
      );
    case 'not_a_receipt':
      throw new ReceiptRejectedError('the document is not a receipt');
    case 'unreadable':
      throw new ReceiptRejectedError('the receipt is not readable');
  }
  if (reading.receiptCount > 1) {
    throw new ReceiptRejectedError('the document contains several receipts');
  }
  // a receipt in which the model sees no receipt: a contradiction, not data
  if (reading.receiptCount < 1) {
    throw new ReceiptRejectedError('the receipt is not readable');
  }
  if (new Set(reading.vatRates).size > 1) {
    throw new ReceiptRejectedError('several VAT rates are not supported');
  }
  // French rates only (decision 016): another rate, or none printed, would
  // make an invoice the accountant must complete in Pennylane
  if (reading.vatRates.length === 0) {
    throw new ReceiptRejectedError('no VAT rate is printed');
  }
  // one distinct rate (checked above); 5.5 → 550
  const vatRateBasisPoints = Math.round(reading.vatRates[0] * 100);
  if (!transformFrenchVatRateToPennylaneVatRate(vatRateBasisPoints)) {
    throw new ReceiptRejectedError('only French VAT rates are supported');
  }

  const supplierName = reading.supplierName?.trim();
  if (!supplierName) throw missing('supplier');
  if (reading.totalAmount === null) throw missing('total');
  if (reading.vatAmount === null) throw missing('VAT');
  if (reading.totalAmount < 0 || reading.vatAmount < 0) {
    throw new ReceiptRejectedError(
      'credit notes and refunds are not supported',
    );
  }
  if (reading.totalAmount === 0) {
    throw new ReceiptRejectedError('the total is zero');
  }
  if (reading.vatAmount > reading.totalAmount) {
    throw new ReceiptRejectedError('the VAT exceeds the total');
  }
  const issuedOn = parseDay(reading.issuedOn);
  if (!issuedOn) throw missing('date');
  if (issuedOn > addDays(new Date(), FUTURE_TOLERANCE_DAYS)) {
    throw new ReceiptRejectedError('the date is in the future');
  }
  const currency = reading.currency?.trim().toUpperCase() ?? '';
  if (!ISO_CURRENCY.test(currency)) throw missing('currency');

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
    totalCents: toCents(reading.totalAmount),
    vatCents: toCents(reading.vatAmount),
    vatRateBasisPoints,
    currency,
  };
}

function missing(field: string): ReceiptRejectedError {
  return new ReceiptRejectedError(`the ${field} is missing or not readable`);
}
