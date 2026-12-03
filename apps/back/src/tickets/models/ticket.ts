import type { InvoiceDetails } from './invoice-details.js';
import type { SourceMessage } from './source-message.js';
import type { PennylaneInfo } from './pennylane-info.js';
import type {
  ManualMatchingIssue,
  TicketState,
  TicketStateOf,
  TicketStatus,
} from './ticket-state.js';
import {
  statusesAllowedFor,
  type TicketStateBefore,
  type TicketTransition,
} from './ticket-transitions.js';
import { reactionForStatus, type Reaction } from './reaction.js';
import { InvalidTicketTransitionError } from '../errors/invalid-ticket-transition.error.js';
import { addDays } from '../../utils/index.js';

/**
 * How long after its due date a payment is looked for: paid late, or booked
 * by the bank and synced by Pennylane days later. Still unmatched that long
 * after its due date (or its import, when later), a ticket is left to the
 * accountant (decision 022).
 */
const MANUAL_AFTER_DAYS = 10;
/** Paid a few days before the invoice is dated (an order invoiced when shipped). */
const PAID_BEFORE_ISSUE_DAYS = 3;

/** The days a payment is looked for, both included. */
export interface PaymentWindow {
  from: Date;
  to: Date;
}

export type TicketProps = {
  id: string;
  companyId: string;
  userId: string;
  /** The user's message carrying the document. */
  source: SourceMessage;
  caption: string | null;
  state: TicketState;
  /** Reaction currently shown on the channel, which may lag behind the status. */
  displayedReaction: Reaction | null;
  /** Our recap message on the channel, once sent: rewritten with the outcome. */
  recapMessageId: string | null;
  createdAt: Date;
};

/** A ticket validated by the user, its Pennylane import in progress. */
export type ImportingTicket = Ticket & {
  readonly state: Readonly<TicketStateOf<'IMPORTING'>>;
};

/** A ticket imported in Pennylane, awaiting its bank transaction. */
export type PendingMatchTicket = Ticket & {
  readonly state: Readonly<TicketStateOf<'PENDING_MATCH'>>;
  readonly invoiceDetails: InvoiceDetails;
  readonly pennylaneInvoiceId: number;
  readonly paymentWindow: PaymentWindow;
  readonly manualMatchingAt: Date;
};

export class Ticket {
  readonly id: string;
  readonly companyId: string;
  readonly userId: string;
  readonly source: SourceMessage;
  readonly caption: string | null;
  readonly createdAt: Date;
  private _state: TicketState;
  private _displayedReaction: Reaction | null;
  private _recapMessageId: string | null;

  private constructor(props: TicketProps) {
    this.id = props.id;
    this.companyId = props.companyId;
    this.userId = props.userId;
    this.source = props.source;
    this.caption = props.caption;
    this.createdAt = props.createdAt;
    this._state = props.state;
    this._displayedReaction = props.displayedReaction;
    this._recapMessageId = props.recapMessageId;
  }

  /** A new ticket for a document just received on a messaging channel. */
  static create(props: {
    id: string;
    companyId: string;
    userId: string;
    source: SourceMessage;
    caption?: string | null;
  }): Ticket {
    return new Ticket({
      ...props,
      caption: props.caption ?? null,
      state: { status: 'RECEIVED' },
      displayedReaction: null,
      recapMessageId: null,
      createdAt: new Date(),
    });
  }

  /** Rebuilds a ticket from storage, without running business rules. */
  static restore(props: TicketProps): Ticket {
    return new Ticket(props);
  }

  get state(): Readonly<TicketState> {
    return this._state;
  }

  get status(): TicketStatus {
    return this._state.status;
  }

  /** Narrows the ticket, so its invoice details and supplier can be read. */
  isImporting(): this is ImportingTicket {
    return this._state.status === 'IMPORTING';
  }

  /** What its supplier invoice is made of, once read; `null` before. */
  get invoiceDetails(): InvoiceDetails | null {
    return 'invoiceDetails' in this._state ? this._state.invoiceDetails : null;
  }

  /** Its invoice in Pennylane once imported; `null` before. */
  get pennylaneInvoiceId(): number | null {
    return 'pennylaneInfo' in this._state
      ? this._state.pennylaneInfo.invoiceId
      : null;
  }

  /**
   * When its payment is looked for: from a few days before its issue date
   * to 10 days after its due date; `null` before the reading.
   */
  get paymentWindow(): PaymentWindow | null {
    const invoiceDetails = this.invoiceDetails;
    if (!invoiceDetails) return null;
    return {
      from: addDays(invoiceDetails.issuedOn, -PAID_BEFORE_ISSUE_DAYS),
      to: addDays(invoiceDetails.dueOn, MANUAL_AFTER_DAYS),
    };
  }

  /**
   * When, still unmatched, it is left to the accountant: 10 days after its
   * due date, or after its import when later (a receipt sent weeks after its
   * payment); `null` before the import.
   */
  get manualMatchingAt(): Date | null {
    if (!('pennylaneInfo' in this._state)) return null;
    const { dueOn } = this._state.invoiceDetails;
    const { importedAt } = this._state.pennylaneInfo;
    return addDays(importedAt > dueOn ? importedAt : dueOn, MANUAL_AFTER_DAYS);
  }

  /** Narrows the ticket, so its Pennylane invoice can be read. */
  isPendingMatch(): this is PendingMatchTicket {
    return this._state.status === 'PENDING_MATCH';
  }

  /** The receipt data has been read: the recap can be sent for validation. */
  recordInvoiceDetails(invoiceDetails: InvoiceDetails) {
    this.stateAllowing('recordInvoiceDetails');
    this._state = { status: 'AWAITING_VALIDATION', invoiceDetails };
  }

  /** The same document was already sent before. */
  markAsDuplicate() {
    this.stateAllowing('markAsDuplicate');
    this._state = { status: 'DUPLICATE' };
  }

  /** The user validated the recap: the Pennylane import starts. */
  startImport() {
    const { invoiceDetails } = this.stateAllowing('startImport');
    this._state = { status: 'IMPORTING', invoiceDetails };
  }

  /** The invoice has been created in Pennylane, waiting for its bank transaction. */
  recordPennylaneImport(pennylaneInfo: PennylaneInfo) {
    const { invoiceDetails } = this.stateAllowing('recordPennylaneImport');
    this._state = { status: 'PENDING_MATCH', invoiceDetails, pennylaneInfo };
  }

  /** The user rejected the recap. */
  cancel() {
    const { invoiceDetails } = this.stateAllowing('cancel');
    this._state = { status: 'CANCELLED', invoiceDetails };
  }

  /**
   * The invoice has been matched with a bank transaction, in Pennylane (which
   * keeps which one).
   */
  matchTransaction() {
    const { invoiceDetails, pennylaneInfo } =
      this.stateAllowing('matchTransaction');
    this._state = { status: 'MATCHED', invoiceDetails, pennylaneInfo };
  }

  /** No transaction found: the invoice has to be matched by hand in Pennylane. */
  requireManualMatching(issue: ManualMatchingIssue) {
    const { invoiceDetails, pennylaneInfo } = this.stateAllowing(
      'requireManualMatching',
    );
    this._state = { status: 'MANUAL', invoiceDetails, pennylaneInfo, issue };
  }

  /** Processing failed, the user has to send the document again. */
  fail(issue: string) {
    const state = this.stateAllowing('fail');
    this._state = {
      status: 'FAILED',
      issue,
      // keep the invoice details, if the failure happened after the reading
      invoiceDetails: state.status === 'RECEIVED' ? null : state.invoiceDetails,
    };
  }

  // --- Recap on the channel ---

  get recapMessageId(): string | null {
    return this._recapMessageId;
  }

  /** Records the recap message sent for this ticket, once sent. */
  recordRecapMessage(messageId: string) {
    this._recapMessageId = messageId;
  }

  // --- Reaction on the channel ---

  get displayedReaction(): Reaction | null {
    return this._displayedReaction;
  }

  /** The reaction the user should see for the current status. */
  get expectedReaction(): Reaction | null {
    return reactionForStatus(this._state.status);
  }

  /** True when the channel does not show the reaction the status calls for. */
  get isReactionOutdated(): boolean {
    return this.expectedReaction !== this._displayedReaction;
  }

  /** Records the reaction actually shown on the channel, once it has been sent. */
  markReactionAsDisplayed(reaction: Reaction | null) {
    this._displayedReaction = reaction;
  }

  /**
   * The current state, narrowed to the statuses `transition` may start from;
   * throws InvalidTicketTransitionError from any other status.
   */
  private stateAllowing<T extends TicketTransition>(
    transition: T,
  ): TicketStateBefore<T> {
    const allowed = statusesAllowedFor(transition);
    if (!allowed.includes(this._state.status)) {
      throw new InvalidTicketTransitionError(
        transition,
        this._state.status,
        allowed,
      );
    }
    return this._state as TicketStateBefore<T>;
  }
}
