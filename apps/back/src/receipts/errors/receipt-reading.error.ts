import {
  DOCUMENT_READ_ERROR_CODES,
  type DocumentReadErrorCode,
} from '../../ai/index.js';
import {
  PENNYLANE_ERROR_CODES,
  type PennylaneErrorCode,
} from '../../pennylane/index.js';
import {
  RECEIPT_REJECTION_CODES,
  type ReceiptRejectionCode,
} from './receipt-rejected.error.js';

/**
 * Why reading a receipt failed: refused or unreadable (`RECEIPT_*`), the AI
 * failed (`AI_*`), or the company's suppliers could not be listed
 * (`PENNYLANE_*`).
 */
export type ReceiptReadingErrorCode =
  ReceiptRejectionCode | DocumentReadErrorCode | PennylaneErrorCode;

/** Every ReceiptReadingErrorCode, for a check at runtime. */
export const RECEIPT_READING_ERROR_CODES: readonly ReceiptReadingErrorCode[] = [
  ...RECEIPT_REJECTION_CODES,
  ...DOCUMENT_READ_ERROR_CODES,
  ...PENNYLANE_ERROR_CODES,
];

/**
 * Reading a receipt failed for a known reason. Its `code` is safe to keep
 * (the caller tells the user its text); the details are in `cause` (and
 * logged by ReceiptReaderService).
 */
export class ReceiptReadingError extends Error {
  constructor(
    readonly code: ReceiptReadingErrorCode,
    options: { cause: unknown },
  ) {
    super(`Receipt reading failed: ${code}`, options);
    this.name = 'ReceiptReadingError';
  }
}
