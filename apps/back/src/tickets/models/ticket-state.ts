import { PENNYLANE_ERROR_CODES } from '../../pennylane/index.js';
import { RECEIPT_READING_ERROR_CODES } from '../../receipts/index.js';
import type { InvoiceDetails } from './invoice-details.js';
import type { PennylaneInfo } from './pennylane-info.js';

/**
 * Why a ticket failed, as a code: stored as is, turned into a text only when
 * shown to the user (`messages/failure-code-text.ts`).
 */
export const FAILURE_CODES = [
  /** the reading: refused (`RECEIPT_*`), the AI (`AI_*`), the suppliers not listed (`PENNYLANE_*`) */
  ...RECEIPT_READING_ERROR_CODES,
  /** the import */
  ...PENNYLANE_ERROR_CODES,
  /** an unknown error while reading: an incident */
  'TICKET_READING_UNEXPECTED',
  /** the recap (or the preview) could not be sent: the ticket could never be answered */
  'TICKET_RECAP_NOT_SENT',
  /** Pennylane not connected before the link expired: another receipt replaced it (decision 034) */
  'TICKET_CONNECTION_EXPIRED',
  /** an unknown error while importing: an incident */
  'TICKET_IMPORT_UNEXPECTED',
] as const;

export type FailureCode = (typeof FAILURE_CODES)[number];

/** Why a ticket is left to be matched by hand in Pennylane. */
export type ManualMatchingCode =
  /** deleted or archived in Pennylane */
  | 'TICKET_INVOICE_NOT_IN_PENNYLANE'
  /** no single fitting transaction within 10 days of the import */
  | 'TICKET_NO_MATCH_IN_TIME';

/**
 * What a ticket holds at each step of its lifecycle.
 *
 * Each variant only carries the data that exists at that step, so an
 * inconsistent ticket (e.g. MATCHED without its Pennylane invoice) cannot be built.
 * Check `status` first and TypeScript narrows to the matching variant.
 */
export type TicketState =
  /**
   * File downloaded, reading in progress. `beforeConnection`: received
   * before its company connected Pennylane, its first reading: its user's
   * one receipt waiting for the connection (decision 034).
   */
  | { status: 'RECEIVED'; beforeConnection: boolean }
  /**
   * Read before the company connected Pennylane (without its suppliers): a
   * preview sent with the connection link. Read again once connected
   * (decision 034).
   */
  | { status: 'AWAITING_CONNECTION'; invoiceDetails: InvoiceDetails }
  /** Data extracted, recap sent to the user for validation. */
  | { status: 'AWAITING_VALIDATION'; invoiceDetails: InvoiceDetails }
  /** Validated by the user, Pennylane import in progress. */
  | { status: 'IMPORTING'; invoiceDetails: InvoiceDetails }
  /** Imported in Pennylane, bank transaction not there yet. */
  | {
      status: 'PENDING_MATCH';
      invoiceDetails: InvoiceDetails;
      pennylaneInfo: PennylaneInfo;
    }
  /** Matched with a bank transaction. Final. */
  | {
      status: 'MATCHED';
      invoiceDetails: InvoiceDetails;
      pennylaneInfo: PennylaneInfo;
    }
  /**
   * Imported, but the bank match is left to the accountant, by hand in
   * Pennylane (`errorCode`: why). The user must not send it again. Final.
   */
  | {
      status: 'MANUAL';
      invoiceDetails: InvoiceDetails;
      pennylaneInfo: PennylaneInfo;
      errorCode: ManualMatchingCode;
    }
  /**
   * Processing failed, the user has to send the document again (`errorCode`:
   * why, its text shown to the user). Final.
   */
  | {
      status: 'FAILED';
      errorCode: FailureCode;
      invoiceDetails: InvoiceDetails | null;
    }
  /** The user rejected the recap. Final. */
  | { status: 'CANCELLED'; invoiceDetails: InvoiceDetails }
  /** Same document already sent before. Final. */
  | { status: 'DUPLICATE' };

export type TicketStatus = TicketState['status'];

/** The state variant matching one or more statuses. */
export type TicketStateOf<S extends TicketStatus> = Extract<
  TicketState,
  { status: S }
>;
