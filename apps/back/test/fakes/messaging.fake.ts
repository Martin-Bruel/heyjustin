import {
  type Channel,
  ChannelStrategy,
  MessagingUnavailableError,
  type ClickHandler,
  type MessageHandler,
  type OutgoingMessage,
  type ProcessingTarget,
  type ReactionUpdate,
} from '../../src/messaging/index.js';

/** A messaging app that records what we send, plugged into the real gateway. */
export class RecordingStrategy extends ChannelStrategy {
  readonly sent: Omit<OutgoingMessage, 'channel'>[] = [];
  readonly reactions: Omit<ReactionUpdate, 'channel'>[] = [];
  /** processing indicators shown, and whether each was stopped */
  readonly processing: { messageId: string; stopped: () => boolean }[] = [];
  /** makes showProcessing fail, like an app refusing it */
  processingError: Error | null = null;
  clickHandler: ClickHandler | null = null;
  /** what the gateway subscribed: call it to receive a message */
  messageHandler: MessageHandler | null = null;

  constructor(readonly channel: Channel = 'DISCORD') {
    super();
  }

  listen(handler: MessageHandler) {
    this.messageHandler = handler;
  }
  listenToClicks(handler: ClickHandler) {
    this.clickHandler = handler;
  }
  /** Returns `sent-<n>`, the n-th message sent. */
  async send(message: Omit<OutgoingMessage, 'channel'>) {
    this.sent.push(message);
    return `sent-${this.sent.length}`;
  }
  async showProcessing(
    target: Omit<ProcessingTarget, 'channel'>,
    signal: AbortSignal,
  ) {
    if (this.processingError) throw this.processingError;
    this.processing.push({
      messageId: target.messageId,
      stopped: () => signal.aborted,
    });
  }
  async react(update: Omit<ReactionUpdate, 'channel'>) {
    this.reactions.push(update);
  }
  async download() {
    return Buffer.from('');
  }
}

/** Discord down, as the messaging module reports it: an expected failure. */
export function discordDown() {
  return new MessagingUnavailableError('DISCORD');
}
