import type { ErrorLog, LoggableError } from '../../logging/index.js';

/** Why a document could not be read: one code per class below. */
export const DOCUMENT_READ_ERROR_CODES = [
  'AI_INVALID_ANSWER',
  'AI_BUDGET_EXCEEDED',
  'AI_PROVIDER_UNAVAILABLE',
  'AI_REQUEST_REJECTED',
  'AI_UNSUPPORTED_TYPE',
  'AI_UNEXPECTED',
] as const;

export type DocumentReadErrorCode = (typeof DOCUMENT_READ_ERROR_CODES)[number];

/**
 * The AI could not read a document: one class per reason below. Its `code`
 * is what a ticket stores (its text told to the user by the module that
 * talks to them); its fixed message is for the logs: never the
 * model's answer nor the provider's message, which can hold the document's
 * data.
 */
export abstract class DocumentReadError extends Error implements LoggableError {
  protected constructor(
    message: string,
    readonly code: DocumentReadErrorCode,
  ) {
    super(message);
    this.name = new.target.name;
  }

  toLog(): ErrorLog {
    return { name: this.name, message: this.message, code: this.code };
  }
}

/** The answer does not match the expected format (the schema). */
export class DocumentReadInvalidAnswerError extends DocumentReadError {
  constructor() {
    super('AI answer did not match the expected format', 'AI_INVALID_ANSWER');
  }
}

/** The call exceeded its budget. */
export class DocumentReadBudgetExceededError extends DocumentReadError {
  constructor() {
    super('AI call exceeded its budget', 'AI_BUDGET_EXCEEDED');
  }
}

/** Timeouts, open circuit, 5xx, 429, network: the provider, not the request. */
export class DocumentReadProviderUnavailableError extends DocumentReadError {
  constructor() {
    super('AI provider unavailable', 'AI_PROVIDER_UNAVAILABLE');
  }
}

/** A 4xx other than 408/409/429: our request is wrong (model, schema, file). */
export class DocumentReadRequestRejectedError extends DocumentReadError {
  constructor() {
    super('AI provider rejected the request', 'AI_REQUEST_REJECTED');
  }
}

/** The provider cannot read this kind of file (e.g. a PDF on a local server). */
export class DocumentReadUnsupportedTypeError extends DocumentReadError {
  constructor() {
    super(
      'Document type not supported by the AI provider',
      'AI_UNSUPPORTED_TYPE',
    );
  }
}

/** Any other failure of the call. */
export class DocumentReadUnexpectedError extends DocumentReadError {
  constructor() {
    super('AI call failed unexpectedly', 'AI_UNEXPECTED');
  }
}
