import type { LoggableError } from '../../logging/index.js';

/**
 * The ticket's user cannot be reached on the channel the ticket came from:
 * gone, or moved to another channel. A known failure (`toLogFields`).
 */
export class TicketRecipientUnavailableError
  extends Error
  implements LoggableError
{
  constructor(
    ticketId: string,
    /** a fixed text: no personal data */
    readonly reason: string,
  ) {
    super(`Cannot notify the user of ticket ${ticketId}: ${reason}`);
    this.name = 'TicketRecipientUnavailableError';
  }

  toLogFields() {
    return { failure: 'recipientUnavailable', reason: this.reason };
  }
}
