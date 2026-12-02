import type { InvoiceDetails } from './invoice-details.js';
import type { PennylaneInfo } from './pennylane-info.js';

/** Why a ticket is left to be matched by hand in Pennylane. */
export type ManualMatchingIssue =
  /** deleted or archived in Pennylane */
  | 'invoice_not_in_pennylane'
  /** no single fitting transaction within 10 days of the import */
  | 'no_match_in_time';

/**
 * What a ticket holds at each step of its lifecycle.
 *
 * Each variant only carries the data that exists at that step, so an
 * inconsistent ticket (e.g. MATCHED without its Pennylane invoice) cannot be built.
 * Check `status` first and TypeScript narrows to the matching variant.
 */
export type TicketState =
  /** File downloaded, reading in progress. */
  | { status: 'RECEIVED' }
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
   * Pennylane (`issue`: why). The user must not send it again. Final.
   */
  | {
      status: 'MANUAL';
      invoiceDetails: InvoiceDetails;
      pennylaneInfo: PennylaneInfo;
      issue: ManualMatchingIssue;
    }
  /**
   * Processing failed, the user has to send the document again (`issue`: a
   * fixed text, shown to the user). Final.
   */
  | { status: 'FAILED'; issue: string; invoiceDetails: InvoiceDetails | null }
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
