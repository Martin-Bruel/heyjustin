import type { ErrorLog, LoggableError } from '../../logging/index.js';

/**
 * The ticket's user cannot be reached on the channel the ticket came from:
 * one class per case below. An expected failure: the class says which.
 */
export abstract class TicketRecipientUnavailableError
  extends Error
  implements LoggableError
{
  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }

  toLog(): ErrorLog {
    return { name: this.name, message: this.message };
  }
}

/** The ticket's user no longer exists. */
export class TicketUserNotFoundError extends TicketRecipientUnavailableError {
  constructor() {
    super("The ticket's user no longer exists");
  }
}

/**
 * The ticket's user moved to another channel (a user has one, decision
 * 002): the message the ticket came from is out of reach.
 */
export class TicketUserMovedError extends TicketRecipientUnavailableError {
  constructor() {
    super("The ticket's user moved to another messaging channel");
  }
}
