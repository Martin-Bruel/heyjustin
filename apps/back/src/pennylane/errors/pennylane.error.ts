import type { ErrorLog, LoggableError } from '../../logging/index.js';

/**
 * A Pennylane call failed: one class per reason below. The class says what
 * failed, the caller's log what it asked. Fixed messages, with no data:
 * safe to store on a ticket and show to the user.
 */
export abstract class PennylaneError extends Error implements LoggableError {
  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }

  toLog(): ErrorLog {
    return { name: this.name, message: this.message };
  }
}

/** The company has no Pennylane token: no call was made. */
export class PennylaneNotConnectedError extends PennylaneError {
  constructor() {
    super('Pennylane is not connected for this company');
  }
}

/** 401: the token is wrong, revoked or expired (tokens can expire). */
export class PennylaneUnauthorizedError extends PennylaneError {
  constructor() {
    super('Pennylane token invalid or expired');
  }
}

/** 403: the token lacks a scope (created read-only?). */
export class PennylaneForbiddenError extends PennylaneError {
  constructor() {
    super('Pennylane token lacks a permission');
  }
}

/** 404 */
export class PennylaneNotFoundError extends PennylaneError {
  constructor() {
    super('Pennylane resource not found');
  }
}

/** 409: a resource not ready yet (an uploaded file being processed). */
export class PennylaneConflictError extends PennylaneError {
  constructor(
    /** the request asked to retry it (`retryOnConflict`) */
    readonly retryable: boolean,
  ) {
    super('Pennylane resource in conflict');
  }
}

/**
 * What Pennylane said of a refused request, allow-listed: never `payload`,
 * which echoes the value sent (amounts, supplier names).
 */
export interface PennylaneRejection {
  /** e.g. NotEnumInclude, InvalidPattern */
  code?: string;
  /** the field at fault, e.g. invoice_lines.0.vat_rate */
  field?: string;
  /** truncated */
  message?: string;
}

/** 400, 422: our request is wrong; Pennylane says why, for the logs. */
export class PennylaneRejectedError extends PennylaneError {
  constructor(readonly rejection: PennylaneRejection = {}) {
    super('Pennylane rejected the request');
  }

  override toLog(): ErrorLog {
    return { ...super.toLog(), payload: { ...this.rejection } };
  }
}

/** 429, after the retries. */
export class PennylaneRateLimitedError extends PennylaneError {
  constructor(
    /** the wait Pennylane asked for, in ms; the retry follows it */
    readonly retryAfterMs?: number,
  ) {
    super('Pennylane rate limit exceeded');
  }
}

/** 5xx, timeout, network, or calls paused by the circuit breaker. */
export class PennylaneUnavailableError extends PennylaneError {
  constructor() {
    super('Pennylane unavailable');
  }
}

/** A file type Pennylane does not accept (e.g. HEIC): no call was made. */
export class PennylaneUnsupportedFileError extends PennylaneError {
  constructor() {
    super('File type not accepted by Pennylane');
  }
}
