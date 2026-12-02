import type { TicketStatus } from '../models/ticket-state.js';

/** A flow was given a ticket in a status it does not handle: a bug. */
export class UnexpectedTicketStatusError extends Error {
  constructor(
    readonly ticketId: string,
    readonly status: TicketStatus,
    readonly expected: TicketStatus,
  ) {
    super(`Ticket ${ticketId} is ${status}, not ${expected}`);
    this.name = 'UnexpectedTicketStatusError';
  }
}
