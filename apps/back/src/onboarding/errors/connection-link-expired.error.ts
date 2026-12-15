import type { ErrorLog, LoggableError } from '../../logging/index.js';

/**
 * The connection link is used, expired or unknown (the same to the page:
 * send the receipt again on WhatsApp for a new one).
 */
export class ConnectionLinkExpiredError extends Error implements LoggableError {
  constructor() {
    super('Connection link used, expired or unknown');
    this.name = 'ConnectionLinkExpiredError';
  }

  toLog(): ErrorLog {
    return { name: this.name, message: this.message };
  }
}
