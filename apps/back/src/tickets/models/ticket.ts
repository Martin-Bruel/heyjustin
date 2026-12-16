import type { InvoiceDetails } from './invoice-details.js';
import type { SourceMessage } from './source-message.js';
import type { PennylaneInfo } from './pennylane-info.js';
import type {
  FailureCode,
  ManualMatchingCode,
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
/**
 * How long a receipt waits for its company to connect Pennylane: less than
 * WhatsApp's 24-hour window, opened by the user's message, so the recap that
 * follows the connection is never a template (decision 034).
 */
const CONNECTION_WAIT_HOURS = 23;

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
  createdAt: Date;
  /** When the user validated the recap; `null` before. */
  validatedAt: Date | null;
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
  private _validatedAt: Date | null;

  private constructor(props: TicketProps) {
    this.id = props.id;
    this.companyId = props.companyId;
    this.userId = props.userId;
    this.source = props.source;
    this.caption = props.caption;
    this.createdAt = props.createdAt;
    this._state = props.state;
    this._displayedReaction = props.displayedReaction;
    this._validatedAt = props.validatedAt;
  }

  /** A new ticket for a document just received on a messaging channel. */
  static create({
    beforeConnection = false,
    ...props
  }: {
    id: string;
    companyId: string;
    userId: string;
    source: SourceMessage;
    caption?: string | null;
    /** received before its company connected Pennylane (decision 034) */
    beforeConnection?: boolean;
  }): Ticket {
    return new Ticket({
      ...props,
      caption: props.caption ?? null,
      state: { status: 'RECEIVED', beforeConnection },
      displayedReaction: null,
      createdAt: new Date(),
      validatedAt: null,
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

  /** When the user validated the recap; `null` before. */
  get validatedAt(): Date | null {
    return this._validatedAt;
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

  /**
   * Until when it waits for its company to connect Pennylane, and the
   * connection link is valid (decision 034).
   */
  /**
   * Whether it is its user's receipt waiting for the connection to
   * Pennylane: being read, or read, before it (decision 034). One per user,
   * held by the database.
   */
  get isWaitingForConnection(): boolean {
    const state = this._state;
    return (
      state.status === 'AWAITING_CONNECTION' ||
      (state.status === 'RECEIVED' && state.beforeConnection)
    );
  }

  get connectionExpiresAt(): Date {
    return new Date(
      this.createdAt.getTime() + CONNECTION_WAIT_HOURS * 60 * 60 * 1000,
    );
  }

  /** The receipt data has been read: the recap can be sent for validation. */
  recordInvoiceDetails(invoiceDetails: InvoiceDetails) {
    this.stateAllowing('recordInvoiceDetails');
    this._state = { status: 'AWAITING_VALIDATION', invoiceDetails };
  }

  /**
   * Read before the company connected Pennylane (without its suppliers):
   * waits for the connection, then is read again (decision 034).
   */
  awaitConnection(invoiceDetails: InvoiceDetails) {
    this.stateAllowing('awaitConnection');
    this._state = { status: 'AWAITING_CONNECTION', invoiceDetails };
  }

  /** The company connected Pennylane: read again, with its suppliers. */
  restartReading() {
    this.stateAllowing('restartReading');
    this._state = { status: 'RECEIVED', beforeConnection: false };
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
    this._validatedAt = new Date();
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
  requireManualMatching(errorCode: ManualMatchingCode) {
    const { invoiceDetails, pennylaneInfo } = this.stateAllowing(
      'requireManualMatching',
    );
    this._state = {
      status: 'MANUAL',
      invoiceDetails,
      pennylaneInfo,
      errorCode,
    };
  }

  /** Processing failed, the user has to send the document again. */
  fail(errorCode: FailureCode) {
    const state = this.stateAllowing('fail');
    this._state = {
      status: 'FAILED',
      errorCode,
      // keep the invoice details, if the failure happened after the reading
      invoiceDetails: 'invoiceDetails' in state ? state.invoiceDetails : null,
    };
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
