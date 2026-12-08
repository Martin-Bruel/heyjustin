import {
  MessagingNotFoundError,
  MessagingRateLimitedError,
  MessagingRejectedError,
  MessagingUnavailableError,
  MessagingUnreachableError,
} from '../errors/messaging.error.js';

/**
 * WhatsApp's failures, as the messaging module knows them (decision 024):
 * every method of WhatsAppClient throws `toWhatsAppError` of what it caught.
 */

export class WhatsAppUnreachableError extends MessagingUnreachableError {
  constructor() {
    super('WHATSAPP');
  }
}

export class WhatsAppNotFoundError extends MessagingNotFoundError {
  constructor() {
    super('WHATSAPP');
  }
}

export class WhatsAppRateLimitedError extends MessagingRateLimitedError {
  constructor() {
    super('WHATSAPP');
  }
}

export class WhatsAppRejectedError extends MessagingRejectedError {
  constructor() {
    super('WHATSAPP');
  }
}

export class WhatsAppUnavailableError extends MessagingUnavailableError {
  constructor() {
    super('WHATSAPP');
  }
}

/**
 * A failed answer of the Graph API, or of the media download (no `code`).
 * Internal: turned into a WhatsApp error by `toWhatsAppError`. Meta's text
 * is not kept: it may echo the phone number.
 */
export class WhatsAppApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: number,
    readonly subcode?: number,
  ) {
    super(`WhatsApp API answered HTTP ${status}, code ${code ?? 'none'}`);
    this.name = 'WhatsAppApiError';
  }
}

/**
 * Meta's error codes (developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes).
 * 131047: outside the 24 h window, should not happen (we only answer,
 * decision 023); 131030: not in the test number's allowed list.
 */
const UNREACHABLE_CODES = new Set([131026, 131030, 131047]);
const RATE_LIMITED_CODES = new Set([4, 80007, 130429, 131048, 131056]);
const UNAVAILABLE_CODES = new Set([1, 2, 131000, 131016]);
/** `GET /{media-id}` of an unknown or expired media: code 100, subcode 33 */
const OBJECT_NOT_FOUND = { code: 100, subcode: 33 };

/** A system code of a failed connection: ECONNRESET, UND_ERR_CONNECT_TIMEOUT… */
const CONNECTION_FAILED_CODE = /^(E[A-Z]+|UND_ERR_[A-Z_]+)$/;

/**
 * The error of ours a WhatsApp error means; any other error as is: not
 * WhatsApp's, a bug.
 */
export function toWhatsAppError(error: unknown): unknown {
  // undici puts the system code on the error, or on its cause (`fetch failed`)
  const systemCode =
    error instanceof Error
      ? ((error as NodeJS.ErrnoException).code ??
        (error.cause as NodeJS.ErrnoException | undefined)?.code)
      : undefined;

  switch (true) {
    // the API's own codes
    case error instanceof WhatsAppApiError &&
      error.code !== undefined &&
      UNREACHABLE_CODES.has(error.code):
      return new WhatsAppUnreachableError();
    case error instanceof WhatsAppApiError &&
      error.code !== undefined &&
      RATE_LIMITED_CODES.has(error.code):
      return new WhatsAppRateLimitedError();
    case error instanceof WhatsAppApiError &&
      error.code !== undefined &&
      UNAVAILABLE_CODES.has(error.code):
      return new WhatsAppUnavailableError();
    case error instanceof WhatsAppApiError &&
      error.code === OBJECT_NOT_FOUND.code &&
      error.subcode === OBJECT_NOT_FOUND.subcode:
      return new WhatsAppNotFoundError();

    // HTTP: the API without a known code, or the media download
    case error instanceof WhatsAppApiError && error.status === 404:
      return new WhatsAppNotFoundError();
    case error instanceof WhatsAppApiError && error.status === 429:
      return new WhatsAppRateLimitedError();
    case error instanceof WhatsAppApiError && error.status >= 500:
      return new WhatsAppUnavailableError();
    // a message WhatsApp refuses (too long, an invalid parameter), an
    // expired token
    case error instanceof WhatsAppApiError:
      return new WhatsAppRejectedError();

    // WhatsApp not reached: a timeout, a connection that failed
    case error instanceof Error &&
      (error.name === 'AbortError' || error.name === 'TimeoutError'):
    case typeof systemCode === 'string' &&
      CONNECTION_FAILED_CODE.test(systemCode):
      return new WhatsAppUnavailableError();

    default:
      return error;
  }
}
