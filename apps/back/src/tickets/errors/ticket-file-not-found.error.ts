/** A ticket's file is missing: a bug, it is stored with the ticket at its creation. */
export class TicketFileNotFoundError extends Error {
  constructor(readonly ticketId: string) {
    super(`No file for ticket ${ticketId}`);
    this.name = 'TicketFileNotFoundError';
  }
}
