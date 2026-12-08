import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '../../logging/index.js';
import {
  ChannelStrategy,
  type ClickHandler,
  type MessageHandler,
} from '../channel-strategy.js';
import type {
  IncomingAttachment,
  IncomingMessage,
  OutgoingMessage,
  ProcessingTarget,
  ReactionUpdate,
} from '../message.types.js';
import { MESSAGING_LOG_EVENTS } from '../messaging-log-events.js';
import { WhatsAppClient } from './whatsapp.client.js';
import { type WhatsAppConfig, whatsAppConfig } from './whatsapp.config.js';
import {
  messagesChangeSchema,
  notificationSchema,
  type WhatsAppMessage,
} from './whatsapp.models.js';

/** The message types carrying a file, in the field of their name. */
const MEDIA_TYPES = ['image', 'document', 'video', 'audio', 'sticker'] as const;

/**
 * WhatsApp channel (Cloud API): users talk to our business number. Messages
 * arrive on the webhook (WhatsAppWebhookController → `receive`), the rest
 * goes through WhatsAppClient, which turns WhatsApp's errors into the
 * module's (MessagingError). We only answer the user: the 24 h window and
 * templates are not handled (decision 023).
 */
@Injectable()
export class WhatsAppStrategy extends ChannelStrategy {
  readonly channel = 'WHATSAPP';
  private readonly logger = new Logger(WhatsAppStrategy.name);
  private readonly messageHandlers: MessageHandler[] = [];
  private readonly clickHandlers: ClickHandler[] = [];

  constructor(
    private readonly whatsAppClient: WhatsAppClient,
    @Inject(whatsAppConfig.KEY) private readonly whatsAppConfig: WhatsAppConfig,
  ) {
    super();
  }

  listen(handler: MessageHandler): void {
    this.messageHandlers.push(handler);
  }

  listenToClicks(handler: ClickHandler): void {
    this.clickHandlers.push(handler);
  }

  /**
   * A webhook notification, already authenticated: calls the handlers for
   * each message or click to our number. Does not wait for them (the
   * webhook must answer fast); they must not reject: MessagingGateway
   * catches and logs errors for every channel.
   */
  receive(notification: unknown): void {
    const parsed = notificationSchema.safeParse(notification);
    if (!parsed.success) {
      this.logUnreadable(parsed.error.issues.length);
      return;
    }
    const changes = parsed.data.entry
      .flatMap((entry) => entry.changes)
      .filter((change) => change.field === 'messages');
    for (const { value } of changes) {
      const change = messagesChangeSchema.safeParse(value);
      if (!change.success) {
        this.logUnreadable(change.error.issues.length);
        continue;
      }
      // another number of the same Meta app (the test number…)
      if (
        change.data.metadata.phone_number_id !==
        this.whatsAppConfig.phoneNumberId
      ) {
        continue;
      }
      for (const message of change.data.messages ?? []) {
        this.dispatch(message);
      }
      for (const status of change.data.statuses ?? []) {
        if (status.status !== 'failed') continue;
        // accepted by the API, then not delivered (e.g. outside the 24 h window)
        this.logger.warn(
          'WhatsApp message not delivered',
          MESSAGING_LOG_EVENTS.deliveryFailed,
          {
            channel: 'WHATSAPP',
            errorCodes: (status.errors ?? []).map((error) => error.code),
          },
        );
      }
    }
  }

  /** "typing…" for 25 s at most: `signal` is not needed, WhatsApp cannot keep it longer. */
  async showProcessing({
    messageId,
  }: Omit<ProcessingTarget, 'channel'>): Promise<void> {
    await this.whatsAppClient.showTyping(messageId);
  }

  /** A button's style is ignored: WhatsApp's buttons have none. */
  async send({
    recipientId,
    text,
    replyToMessageId,
    buttons,
  }: Omit<OutgoingMessage, 'channel'>): Promise<string> {
    return this.whatsAppClient.sendMessage({
      to: recipientId,
      text,
      replyToMessageId,
      buttons: buttons?.map(({ id, label }) => ({ id, label })),
    });
  }

  async react({
    recipientId,
    messageId,
    emoji,
  }: Omit<ReactionUpdate, 'channel'>): Promise<void> {
    await this.whatsAppClient.react(recipientId, messageId, emoji);
  }

  download(attachment: IncomingAttachment): Promise<Buffer> {
    return this.whatsAppClient.download(attachment.ref);
  }

  /** A click on our button, or any other message; the user's reactions are ignored. */
  private dispatch(message: WhatsAppMessage): void {
    if (message.type === 'reaction') return;
    const buttonId = message.interactive?.button_reply?.id;
    if (buttonId !== undefined && message.context) {
      const click = {
        channel: 'WHATSAPP' as const,
        senderId: message.from,
        messageId: message.context.id,
        buttonId,
      };
      for (const handler of this.clickHandlers) void handler(click);
      return;
    }
    const incoming = toIncomingMessage(message);
    for (const handler of this.messageHandlers) void handler(incoming);
  }

  /** Only the count of issues: a notification holds phone numbers and texts. */
  private logUnreadable(issueCount: number): void {
    this.logger.warn(
      'WhatsApp notification unreadable, ignored',
      MESSAGING_LOG_EVENTS.webhookUnreadable,
      { channel: 'WHATSAPP', issueCount },
    );
  }
}

function toIncomingMessage(message: WhatsAppMessage): IncomingMessage {
  const media = MEDIA_TYPES.map((type) => message[type]).find(
    (file) => file !== undefined,
  );
  return {
    channel: 'WHATSAPP',
    senderId: message.from,
    messageId: message.id,
    text: message.text?.body || media?.caption || null,
    attachments: media
      ? [
          {
            ref: media.id,
            contentType: media.mime_type ?? null,
            filename: media.filename ?? null,
          },
        ]
      : [],
  };
}
