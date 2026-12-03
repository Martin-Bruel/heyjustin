import {
  ChannelStrategy,
  type ClickHandler,
  type MessageEdit,
  type OutgoingMessage,
  type ProcessingTarget,
  type ReactionUpdate,
} from '../../src/messaging/index.js';

/** A messaging app that records what we send, plugged into the real gateway. */
export class RecordingStrategy extends ChannelStrategy {
  readonly channel = 'DISCORD';
  readonly sent: Omit<OutgoingMessage, 'channel'>[] = [];
  readonly edits: Omit<MessageEdit, 'channel'>[] = [];
  readonly reactions: Omit<ReactionUpdate, 'channel'>[] = [];
  /** processing indicators shown, and whether each was stopped */
  readonly processing: { messageId: string; stopped: () => boolean }[] = [];
  /** makes showProcessing fail, like an app refusing it */
  processingError: Error | null = null;
  clickHandler: ClickHandler | null = null;

  listen() {}
  listenToClicks(handler: ClickHandler) {
    this.clickHandler = handler;
  }
  /** Returns `sent-<n>`, the n-th message sent. */
  async send(message: Omit<OutgoingMessage, 'channel'>) {
    this.sent.push(message);
    return `sent-${this.sent.length}`;
  }
  async edit(edit: Omit<MessageEdit, 'channel'>) {
    this.edits.push(edit);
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
