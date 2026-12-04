import {
  DiscordAPIError,
  HTTPError,
  RateLimitError,
  RESTJSONErrorCodes,
} from 'discord.js';
import {
  MessagingNotFoundError,
  MessagingRateLimitedError,
  MessagingRejectedError,
  MessagingUnavailableError,
  MessagingUnreachableError,
} from '../errors/messaging.error.js';

/**
 * Discord's failures, as the messaging module knows them (decision 024):
 * every method of DiscordClient throws `toDiscordError` of what it caught.
 */

export class DiscordUnreachableError extends MessagingUnreachableError {
  constructor() {
    super('DISCORD');
  }
}

export class DiscordNotFoundError extends MessagingNotFoundError {
  constructor() {
    super('DISCORD');
  }
}

export class DiscordRateLimitedError extends MessagingRateLimitedError {
  constructor() {
    super('DISCORD');
  }
}

export class DiscordRejectedError extends MessagingRejectedError {
  constructor() {
    super('DISCORD');
  }
}

export class DiscordUnavailableError extends MessagingUnavailableError {
  constructor() {
    super('DISCORD');
  }
}

/** A system code of a failed connection: ECONNRESET, UND_ERR_CONNECT_TIMEOUT… */
const CONNECTION_FAILED_CODE = /^(E[A-Z]+|UND_ERR_[A-Z_]+)$/;

/**
 * The error of ours a Discord error means; any other error as is: not
 * Discord's, a bug.
 */
export function toDiscordError(error: unknown): unknown {
  // undici puts the system code on the error, or on its cause (`fetch failed`)
  const systemCode =
    error instanceof Error
      ? ((error as NodeJS.ErrnoException).code ??
        (error.cause as NodeJS.ErrnoException | undefined)?.code)
      : undefined;

  switch (true) {
    // the API's own codes
    case error instanceof DiscordAPIError &&
      (error.code === RESTJSONErrorCodes.UnknownUser ||
        // DMs closed, or the bot blocked
        error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser ||
        // a reaction refused: the user blocked the bot
        error.code === RESTJSONErrorCodes.ReactionWasBlocked):
      return new DiscordUnreachableError();
    case error instanceof DiscordAPIError &&
      error.code === RESTJSONErrorCodes.UnknownMessage:
      return new DiscordNotFoundError();
    case error instanceof DiscordAPIError &&
      // too long, too many buttons… an unknown emoji
      (error.code === RESTJSONErrorCodes.InvalidFormBodyOrContentType ||
        error.code === RESTJSONErrorCodes.UnknownEmoji):
      return new DiscordRejectedError();

    // HTTP: the API, or the CDN of the attachments
    case error instanceof HTTPError &&
      // an attachment's signed URL expired, or its message was deleted
      (error.status === 403 || error.status === 404):
      return new DiscordNotFoundError();
    // discord.js queues and retries a rate-limited API call by itself
    // (`rejectOnRateLimit` unset): a 429 comes from the CDN
    case error instanceof RateLimitError:
      return new DiscordRateLimitedError();
    case error instanceof HTTPError && error.status === 429:
      return new DiscordRateLimitedError();
    case (error instanceof DiscordAPIError || error instanceof HTTPError) &&
      error.status >= 500:
      return new DiscordUnavailableError();
    case error instanceof HTTPError:
      return new DiscordRejectedError();

    // Discord not reached: a timeout, a connection that failed
    case error instanceof Error &&
      (error.name === 'AbortError' || error.name === 'TimeoutError'):
    case typeof systemCode === 'string' &&
      CONNECTION_FAILED_CODE.test(systemCode):
      return new DiscordUnavailableError();

    default:
      return error;
  }
}
