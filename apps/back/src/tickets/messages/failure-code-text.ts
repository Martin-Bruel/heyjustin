import type { FailureCode } from '../models/ticket-state.js';

/**
 * What each failure code says to the user, in the reply to a receipt that
 * could not be processed and in the summary. Our fixed texts: no customer
 * data.
 */
export const FAILURE_CODE_TEXTS: Record<FailureCode, string> = {
  // the reading refused the document
  RECEIPT_CREDIT_NOTE:
    'Receipt rejected: credit notes and refunds are not supported',
  RECEIPT_NOT_A_RECEIPT: 'Receipt rejected: the document is not a receipt',
  RECEIPT_UNREADABLE: 'Receipt rejected: the receipt is not readable',
  RECEIPT_SEVERAL_RECEIPTS:
    'Receipt rejected: the document contains several receipts',
  RECEIPT_SEVERAL_VAT_RATES:
    'Receipt rejected: several VAT rates are not supported',
  RECEIPT_NO_VAT_RATE: 'Receipt rejected: no VAT rate is printed',
  RECEIPT_FOREIGN_VAT_RATE:
    'Receipt rejected: only French VAT rates are supported',
  RECEIPT_MISSING_SUPPLIER:
    'Receipt rejected: the supplier is missing or not readable',
  RECEIPT_MISSING_TOTAL:
    'Receipt rejected: the total is missing or not readable',
  RECEIPT_MISSING_VAT: 'Receipt rejected: the VAT is missing or not readable',
  RECEIPT_MISSING_DATE: 'Receipt rejected: the date is missing or not readable',
  RECEIPT_MISSING_CURRENCY:
    'Receipt rejected: the currency is missing or not readable',
  RECEIPT_ZERO_TOTAL: 'Receipt rejected: the total is zero',
  RECEIPT_VAT_ABOVE_TOTAL: 'Receipt rejected: the VAT exceeds the total',
  RECEIPT_FUTURE_DATE: 'Receipt rejected: the date is in the future',
  // the AI could not read it
  AI_INVALID_ANSWER: 'AI answer did not match the expected format',
  AI_BUDGET_EXCEEDED: 'AI call exceeded its budget',
  AI_PROVIDER_UNAVAILABLE: 'AI provider unavailable',
  AI_REQUEST_REJECTED: 'AI provider rejected the request',
  AI_UNSUPPORTED_TYPE: 'Document type not supported by the AI provider',
  AI_UNEXPECTED: 'AI call failed unexpectedly',
  // Pennylane, while reading (the suppliers) or importing
  PENNYLANE_NOT_CONNECTED: 'Pennylane is not connected for this company',
  PENNYLANE_UNAUTHORIZED: 'Pennylane token invalid or expired',
  PENNYLANE_FORBIDDEN: 'Pennylane token lacks a permission',
  PENNYLANE_NOT_FOUND: 'Pennylane resource not found',
  PENNYLANE_CONFLICT: 'Pennylane resource in conflict',
  PENNYLANE_REJECTED: 'Pennylane rejected the request',
  PENNYLANE_RATE_LIMITED: 'Pennylane rate limit exceeded',
  PENNYLANE_UNAVAILABLE: 'Pennylane unavailable',
  PENNYLANE_UNSUPPORTED_FILE: 'File type not accepted by Pennylane',
  // ours
  TICKET_READING_UNEXPECTED: 'Could not read the receipt',
  TICKET_RECAP_NOT_SENT: 'Could not send the recap',
  TICKET_IMPORT_UNEXPECTED: 'Could not import into Pennylane',
};
