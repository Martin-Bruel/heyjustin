import { Logger } from '../../logging/index.js';
import { Injectable } from '@nestjs/common';
import {
  type AiDocument,
  DocumentReadError,
  DocumentReaderService,
} from '../../ai/index.js';
import {
  PennylaneError,
  PennylaneNotConnectedError,
  type PennylaneSupplier,
  PennylaneSuppliersService,
} from '../../pennylane/index.js';
import type { ExtractedSupplier, Extraction } from '../models/extraction.js';
import { ReceiptReadingError } from '../errors/receipt-reading.error.js';
import { ReceiptRejectedError } from '../errors/receipt-rejected.error.js';
import { RECEIPTS_LOG_EVENTS } from '../receipts-log-events.js';
import {
  receiptReadingSchema,
  SIREN_FORMAT,
  toExtraction,
  VAT_NUMBER_FORMAT,
} from '../models/receipt-reading.js';
import { RECEIPT_READING_PROMPT } from './receipt-reading.prompt.js';

/**
 * Above this, only the oldest suppliers are sent to the AI: ~15 tokens per
 * supplier, and a model picks less reliably in a very long list. Identifiers
 * (VAT number, SIREN) still match against every supplier, in code.
 */
export const MAX_SUPPLIERS_SENT = 1_000;

/** Longest note of the sender sent to the AI: a hint, not a text to read. */
export const MAX_NOTE_LENGTH = 300;

/**
 * Reads a receipt in one AI call (the facts printed on it, and which known
 * supplier issued it), then decides in code (decision 012: the AI proposes,
 * the code decides): the checks and the conversion (toExtraction), then the
 * company's existing supplier (matchSupplier).
 * The provider and model come from the ai module: nothing here depends on them.
 */
@Injectable()
export class ReceiptReaderService {
  private readonly logger = new Logger(ReceiptReaderService.name);

  constructor(
    private readonly documentReaderService: DocumentReaderService,
    private readonly pennylaneSuppliersService: PennylaneSuppliersService,
  ) {}

  /**
   * A complete extraction, or throws a ReceiptReadingError: the receipt is
   * refused or unreadable, the AI failed, or the company's suppliers could
   * not be listed (its `code` is safe to keep). Any other error is an
   * incident, thrown as is. `note`: what the sender wrote with the document
   * (a hint, such as the supplier's name on a blurry photo), or `null`.
   *
   * A company not connected to Pennylane yet (a trial, decisions 033 and
   * 034) has no suppliers to match: the supplier is the printed one. Its
   * receipt is read again once Pennylane is connected.
   */
  async read(
    document: AiDocument,
    companyId: string,
    note: string | null,
  ): Promise<Extraction> {
    const startedAt = Date.now();
    try {
      // the company's suppliers, to find the one that issued the receipt
      // (Pennylane down: a PennylaneError); `null` when it has not connected
      // Pennylane yet. Once: identifiers normalized like the printed ones
      // (every comparison below is an equality), oldest first: Pennylane ids
      // grow with time, and among duplicates the oldest wins
      const companySuppliers = await this.pennylaneSuppliersService
        .list(companyId)
        .catch((error: unknown) => {
          if (error instanceof PennylaneNotConnectedError) return null;
          throw error;
        });
      const suppliers = this.normalizeSupplierIdentifiers(
        companySuppliers ?? [],
      ).sort((a, b) => a.id - b.id);
      // one AI call: the facts printed on the document (helped by the
      // sender's note), and which of the known suppliers issued it (the first
      // MAX_SUPPLIERS_SENT are sent)
      const reading = await this.documentReaderService.read({
        document,
        schema: receiptReadingSchema,
        schemaName: 'receipt',
        instructions: RECEIPT_READING_PROMPT,
        context: [
          transformNoteToContext(note),
          transformSuppliersToContext(suppliers),
        ]
          .filter((part) => part !== '')
          .join('\n\n'),
        label: 'receipt-reading',
      });
      // every check, then the conversion: the supplier as printed
      const extraction = toExtraction(reading);
      // the company's own supplier when it exists, as Pennylane has it
      const supplier = this.matchSupplier(
        extraction.supplier,
        reading.matchedSupplierId,
        suppliers,
      );
      const finalExtraction: Extraction = { ...extraction, supplier };

      this.logger.log(
        'Receipt reading succeeded',
        RECEIPTS_LOG_EVENTS.readingSucceeded,
        {
          durationMs: Date.now() - startedAt,
          supplierMatched: supplier.pennylaneId !== null,
          pennylaneConnected: companySuppliers !== null,
          withNote: note !== null,
        },
      );
      this.logger.debug(
        'Receipt reading content',
        RECEIPTS_LOG_EVENTS.readingContent,
        {
          supplierName: supplier.name,
          supplierPennylaneId: supplier.pennylaneId,
          issuedOn: finalExtraction.issuedOn,
          dueOn: finalExtraction.dueOn,
          totalCents: finalExtraction.totalCents,
          vatCents: finalExtraction.vatCents,
          vatLines: finalExtraction.vatLines,
          currency: finalExtraction.currency,
        },
      );
      return finalExtraction;
    } catch (error) {
      if (
        error instanceof PennylaneError ||
        error instanceof DocumentReadError ||
        error instanceof ReceiptRejectedError
      ) {
        this.logger.warn(
          'Receipt reading failed',
          RECEIPTS_LOG_EVENTS.readingFailed,
          {
            durationMs: Date.now() - startedAt,
            error,
          },
        );
        throw new ReceiptReadingError(error.code, { cause: error });
      }
      throw error;
    }
  }

  /**
   * The supplier the invoice goes to (decision 012: the AI proposes, the
   * code decides): the company's supplier that issued the receipt, as
   * Pennylane has it; otherwise the printed one unchanged (`pennylaneId:
   * null`), created at the import once the user validates. `suppliers`:
   * identifiers normalized, oldest first.
   */
  private matchSupplier(
    printedSupplier: ExtractedSupplier,
    aiChosenSupplierId: number | null,
    suppliers: readonly PennylaneSupplier[],
  ): ExtractedSupplier {
    const printedVatNumber = printedSupplier.vatNumber;
    const printedSiren = printedSupplier.registrationNumber;

    // Find the supplier by the printed VAT number, else by the printed SIREN:
    // certain, whatever the AI chose
    const supplierByIdentifier =
      suppliers.find(
        (supplier) =>
          printedVatNumber !== null && supplier.vatNumber === printedVatNumber,
      ) ??
      suppliers.find(
        (supplier) => printedSiren !== null && supplier.regNo === printedSiren,
      );

    // Fall back to the supplier the AI chose by name, unless the receipt
    // prints the VAT number or SIREN of another company. E.g. two
    // franchisees of one brand: the receipt of A prints FR11…, the known
    // "Carrefour" is B, FR22…: a new supplier, not B
    const aiChosenSupplier = suppliers.find(
      // the AI answers the id as written in the list
      (supplier) => supplier.id === aiChosenSupplierId,
    );

    // The vatNumber in the receipt is not the same as the one of the AI-chosen supplier
    const printedVatNumberIsAnother =
      printedVatNumber !== null &&
      !!aiChosenSupplier?.vatNumber &&
      aiChosenSupplier.vatNumber !== printedVatNumber;
    // The SIREN in the receipt is not the same as the one of the AI-chosen supplier
    const printedSirenIsAnother =
      printedSiren !== null &&
      !!aiChosenSupplier?.regNo &&
      aiChosenSupplier.regNo !== printedSiren;

    const existingSupplier =
      supplierByIdentifier ??
      (printedVatNumberIsAnother || printedSirenIsAnother
        ? undefined
        : aiChosenSupplier);
    if (existingSupplier) {
      return {
        pennylaneId: existingSupplier.id,
        name: existingSupplier.name,
        vatNumber: existingSupplier.vatNumber,
        registrationNumber: existingSupplier.regNo,
      };
    }
    return printedSupplier;
  }

  /**
   * The identifiers normalized like the printed ones (the reading schema
   * imposes the format on the AI): Pennylane keeps them as typed (spaces,
   * dots, lower case). A malformed one becomes `null`: a wrong identifier is
   * worse than none.
   */
  private normalizeSupplierIdentifiers(
    suppliers: readonly PennylaneSupplier[],
  ): PennylaneSupplier[] {
    return suppliers.map((supplier) => {
      // fr 12 345 678 901 → FR12345678901
      const compactedVatNumber =
        supplier.vatNumber?.toUpperCase().replace(/[\s.-]/g, '') ?? '';
      const vatNumber = VAT_NUMBER_FORMAT.test(compactedVatNumber)
        ? compactedVatNumber
        : null;

      // the SIREN: as is, from a SIRET (SIREN + 5 digits), or inside a
      // French VAT number (FR + 2-character key + SIREN)
      const digits = supplier.regNo?.replace(/[\s.-]/g, '') ?? '';
      let regNo: string | null;
      if (SIREN_FORMAT.test(digits)) {
        regNo = digits;
      } else if (/^\d{14}$/.test(digits)) {
        regNo = digits.slice(0, 9);
      } else {
        regNo = /^FR[0-9A-Z]{2}(\d{9})$/.exec(vatNumber ?? '')?.[1] ?? null;
      }

      return { ...supplier, vatNumber, regNo };
    });
  }
}

/**
 * The sender's note, on one line and cut to MAX_NOTE_LENGTH: a line break
 * cannot start a new "instruction", a long text cannot drown the prompt.
 * Empty when there is none.
 */
function transformNoteToContext(note: string | null): string {
  const flattenedNote = (note ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NOTE_LENGTH);
  return flattenedNote ? `Note from the sender: ${flattenedNote}` : '';
}

/**
 * The known suppliers sent with the document: one line per supplier,
 * `id | name | VAT number | SIREN`. A line break in a name cannot start a
 * new "instruction".
 */
function transformSuppliersToContext(
  suppliers: readonly PennylaneSupplier[],
): string {
  // a long list: only the first ones (the oldest, the list is sorted)
  const truncatedSuppliers = suppliers.slice(0, MAX_SUPPLIERS_SENT);
  if (suppliers.length === 0) {
    return '';
  }

  return [
    'Known suppliers (id | name | VAT number | SIREN):',
    ...truncatedSuppliers.map(
      (supplier) =>
        `${supplier.id} | ${supplier.name.replace(/\s+/g, ' ').trim()} | ${supplier.vatNumber ?? ''} | ${supplier.regNo ?? ''}`,
    ),
  ].join('\n');
}
