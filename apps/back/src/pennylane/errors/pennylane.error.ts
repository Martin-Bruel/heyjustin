import type { ErrorLog, LoggableError } from '../../logging/index.js';

/** Why a Pennylane call failed: one code per class below. */
export const PENNYLANE_ERROR_CODES = [
  'PENNYLANE_NOT_CONNECTED',
  'PENNYLANE_UNAUTHORIZED',
  'PENNYLANE_FORBIDDEN',
  'PENNYLANE_NOT_FOUND',
  'PENNYLANE_CONFLICT',
  'PENNYLANE_REJECTED',
  'PENNYLANE_RATE_LIMITED',
  'PENNYLANE_UNAVAILABLE',
  'PENNYLANE_UNSUPPORTED_FILE',
] as const;

export type PennylaneErrorCode = (typeof PENNYLANE_ERROR_CODES)[number];

/**
 * A Pennylane call failed: one class per reason below. The class says what
 * failed, the caller's log what it asked. Its `code` is what a ticket
 * stores (its text told to the user by the module that talks to them); its
 * fixed message, with no data, is for the logs.
 */
export abstract class PennylaneError extends Error implements LoggableError {
  protected constructor(
    message: string,
    readonly code: PennylaneErrorCode,
  ) {
    super(message);
    this.name = new.target.name;
  }

  toLog(): ErrorLog {
    return { name: this.name, message: this.message, code: this.code };
  }
}

/** The company has no Pennylane token: no call was made. */
export class PennylaneNotConnectedError extends PennylaneError {
  constructor() {
    super(
      'Pennylane is not connected for this company',
      'PENNYLANE_NOT_CONNECTED',
    );
  }
}

/** 401: the token is wrong, revoked or expired (tokens can expire). */
export class PennylaneUnauthorizedError extends PennylaneError {
  constructor() {
    super('Pennylane token invalid or expired', 'PENNYLANE_UNAUTHORIZED');
  }
}

/** 403: the token lacks a scope (created read-only?). */
export class PennylaneForbiddenError extends PennylaneError {
  constructor() {
    super('Pennylane token lacks a permission', 'PENNYLANE_FORBIDDEN');
  }
}

/** 404 */
export class PennylaneNotFoundError extends PennylaneError {
  constructor() {
    super('Pennylane resource not found', 'PENNYLANE_NOT_FOUND');
  }
}

/** 409: a resource not ready yet (an uploaded file being processed). */
export class PennylaneConflictError extends PennylaneError {
  constructor(
    /** the request asked to retry it (`retryOnConflict`) */
    readonly retryable: boolean,
  ) {
    super('Pennylane resource in conflict', 'PENNYLANE_CONFLICT');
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
    super('Pennylane rejected the request', 'PENNYLANE_REJECTED');
  }

  override toLog(): ErrorLog {
    return { ...super.toLog(), details: { ...this.rejection } };
  }
}

/** 429, after the retries. */
export class PennylaneRateLimitedError extends PennylaneError {
  constructor(
    /** the wait Pennylane asked for, in ms; the retry follows it */
    readonly retryAfterMs?: number,
  ) {
    super('Pennylane rate limit exceeded', 'PENNYLANE_RATE_LIMITED');
  }
}

/** 5xx, timeout, network, or calls paused by the circuit breaker. */
export class PennylaneUnavailableError extends PennylaneError {
  constructor() {
    super('Pennylane unavailable', 'PENNYLANE_UNAVAILABLE');
  }
}

/** A file type Pennylane does not accept (e.g. HEIC): no call was made. */
export class PennylaneUnsupportedFileError extends PennylaneError {
  constructor() {
    super('File type not accepted by Pennylane', 'PENNYLANE_UNSUPPORTED_FILE');
  }
}
