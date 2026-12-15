import type { ErrorLog, LoggableError } from '../../logging/index.js';

/** Why a token pasted on the connection page is refused. */
export type TokenRefusal = 'invalid_token' | 'missing_scopes';

/**
 * A token pasted on the connection page, refused before it is stored: not
 * valid, or without every scope the import needs (`missingScopes`).
 */
export class PennylaneTokenRefusedError extends Error implements LoggableError {
  constructor(
    readonly reason: TokenRefusal,
    readonly missingScopes: readonly string[] = [],
  ) {
    super('Pennylane token refused');
    this.name = 'PennylaneTokenRefusedError';
  }

  toLog(): ErrorLog {
    return {
      name: this.name,
      message: this.message,
      code: this.reason,
      details: { missingScopes: this.missingScopes },
    };
  }
}
