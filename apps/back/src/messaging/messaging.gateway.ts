import { type FlowContext, runInLogContext, Logger } from '../logging/index.js';
import type { Channel } from './channel.js';
import { ChannelNotEnabledError } from './errors/messaging.error.js';
import type {
  ChannelStrategy,
  ClickHandler,
  MessageHandler,
} from './channel-strategy.js';
import type {
  IncomingAttachment,
  OutgoingMessage,
  ProcessingTarget,
  ReactionUpdate,
} from './message.types.js';
import { MESSAGING_LOG_EVENTS } from './messaging-log-events.js';

/**
 * Public API of MessagingModule: one entry point for every messaging app.
 * Strategy context: forwards each call to the strategy of the message's
 * channel, so callers never know which apps exist. A call the app could not
 * do rejects with a MessagingError (each app maps its own errors); any other
 * error is a bug.
 */
export class MessagingGateway {
  private readonly logger = new Logger(MessagingGateway.name);
  private readonly byChannel = new Map<Channel, ChannelStrategy>();

  /** `strategies`: the channels enabled in this install, one strategy each. */
  constructor(strategies: ChannelStrategy[]) {
    for (const strategy of strategies) {
      if (this.byChannel.has(strategy.channel)) {
        throw new Error(`Two strategies registered for ${strategy.channel}`);
      }
      this.byChannel.set(strategy.channel, strategy);
    }
  }

  get enabledChannels(): Channel[] {
    return [...this.byChannel.keys()];
  }

  /** Subscribes to messages received on every enabled channel. */
  onMessage(handler: MessageHandler): void {
    for (const strategy of this.byChannel.values()) {
      strategy.listen((message) =>
        this.deliver(
          {
            type: 'message',
            channel: message.channel,
            messageId: message.messageId,
          },
          () => {
            this.logger.debug(
              'Message received',
              MESSAGING_LOG_EVENTS.messageReceived,
              {
                attachmentCount: message.attachments.length,
              },
            );
            return handler(message);
          },
        ),
      );
    }
  }

  /** Subscribes to clicks on our buttons, on every enabled channel. */
  onButtonClick(handler: ClickHandler): void {
    for (const strategy of this.byChannel.values()) {
      strategy.listenToClicks((click) =>
        this.deliver(
          { type: 'click', channel: click.channel, messageId: click.messageId },
          () => {
            this.logger.debug(
              'Button clicked',
              MESSAGING_LOG_EVENTS.buttonClicked,
            );
            return handler(click);
          },
        ),
      );
    }
  }

  // async so a disabled channel rejects the promise instead of throwing synchronously
  /** Returns the id of the sent message on the app. */
  async send({ channel, ...message }: OutgoingMessage): Promise<string> {
    return this.strategyFor(channel).send(message);
  }

  async showProcessing(
    { channel, ...target }: ProcessingTarget,
    signal: AbortSignal,
  ): Promise<void> {
    await this.strategyFor(channel).showProcessing(target, signal);
  }

  async react({ channel, ...update }: ReactionUpdate): Promise<void> {
    await this.strategyFor(channel).react(update);
  }

  async download(
    channel: Channel,
    attachment: IncomingAttachment,
  ): Promise<Buffer> {
    return this.strategyFor(channel).download(attachment);
  }

  /**
   * Entry point of every received message or click: opens its log context
   * (every log of the flow carries its type, channel and messageId) and logs
   * whatever the handler did not handle, the same way for every channel.
   */
  private deliver(
    flow: FlowContext,
    handle: () => Promise<void>,
  ): Promise<void> {
    return runInLogContext(flow, async () => {
      try {
        await handle();
      } catch (error) {
        this.logger.error(
          'Message handler failed',
          MESSAGING_LOG_EVENTS.handlerFailed,
          {
            error,
          },
        );
      }
    });
  }

  private strategyFor(channel: Channel): ChannelStrategy {
    const strategy = this.byChannel.get(channel);
    if (!strategy) throw new ChannelNotEnabledError(channel);
    return strategy;
  }
}
