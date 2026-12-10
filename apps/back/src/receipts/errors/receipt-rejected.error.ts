import type { ErrorLog, LoggableError } from '../../logging/index.js';

/** Why a document read cannot become a ticket: one code per rule of `toExtraction`. */
export const RECEIPT_REJECTION_CODES = [
  /** a credit note, a refund, or a negative amount */
  'RECEIPT_CREDIT_NOTE',
  'RECEIPT_NOT_A_RECEIPT',
  'RECEIPT_UNREADABLE',
  'RECEIPT_SEVERAL_RECEIPTS',
  /** a VAT line without its amounts, or the lines not adding up to the totals */
  'RECEIPT_VAT_BREAKDOWN_UNREADABLE',
  'RECEIPT_NO_VAT_RATE',
  /** a rate that is not French (decision 016) */
  'RECEIPT_FOREIGN_VAT_RATE',
  'RECEIPT_MISSING_SUPPLIER',
  'RECEIPT_MISSING_TOTAL',
  'RECEIPT_MISSING_VAT',
  'RECEIPT_MISSING_DATE',
  'RECEIPT_MISSING_CURRENCY',
  'RECEIPT_ZERO_TOTAL',
  'RECEIPT_VAT_ABOVE_TOTAL',
  'RECEIPT_FUTURE_DATE',
] as const;

export type ReceiptRejectionCode = (typeof RECEIPT_REJECTION_CODES)[number];

/**
 * The document was read, but cannot become a ticket (not a receipt, credit
 * note, no VAT rate…). Its `code` says why, never with the
 * document's data.
 */
export class ReceiptRejectedError extends Error implements LoggableError {
  constructor(readonly code: ReceiptRejectionCode) {
    super(`Receipt rejected: ${code}`);
    this.name = 'ReceiptRejectedError';
  }

  toLog(): ErrorLog {
    return { name: this.name, message: this.message, code: this.code };
  }
}
