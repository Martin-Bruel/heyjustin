import type { LoggableError } from '../../logging/index.js';
import type { Channel } from '../channel.js';

/**
 * A messaging app could not do what we asked: one class per reason below,
 * and each app extends them with its own (`DiscordUnreachableError`…). The
 * class says what failed, the caller's log what it asked. Fixed messages,
 * with no personal data.
 */
export abstract class MessagingError extends Error implements LoggableError {
  protected constructor(
    message: string,
    readonly channel: Channel,
  ) {
    super(message);
    this.name = new.target.name;
  }

  /** The class name (`DiscordUnreachableError`): which app, and why. */
  toLogFields() {
    return { failure: this.name, channel: this.channel };
  }
}

/** No strategy for this channel in this install: no call was made. */
export class ChannelNotEnabledError extends MessagingError {
  constructor(channel: Channel) {
    super('Messaging channel not enabled', channel);
  }
}

/** DMs closed, the bot blocked, an unknown user (WhatsApp: outside the 24 h window). */
export class MessagingUnreachableError extends MessagingError {
  constructor(channel: Channel) {
    super('User unreachable on the messaging app', channel);
  }
}

/** Deleted, or too old (a WhatsApp reaction: 30 days), or a file expired. */
export class MessagingNotFoundError extends MessagingError {
  constructor(channel: Channel) {
    super('Message no longer on the messaging app', channel);
  }
}

export class MessagingRateLimitedError extends MessagingError {
  constructor(channel: Channel) {
    super('Messaging app rate limit exceeded', channel);
  }
}

/** The app refused what we sent (too long, an unknown emoji…). */
export class MessagingRejectedError extends MessagingError {
  constructor(channel: Channel) {
    super('Messaging app rejected the request', channel);
  }
}

/** 5xx, timeout, network. */
export class MessagingUnavailableError extends MessagingError {
  constructor(channel: Channel) {
    super('Messaging app unavailable', channel);
  }
}
