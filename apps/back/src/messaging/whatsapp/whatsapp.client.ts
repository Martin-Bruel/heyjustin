import { Inject, Injectable } from '@nestjs/common';
import { type WhatsAppConfig, whatsAppConfig } from './whatsapp.config.js';
import { toWhatsAppError, WhatsAppApiError } from './whatsapp.errors.js';
import type {
  WhatsAppMediaResponse,
  WhatsAppOutgoingMessage,
  WhatsAppSendResponse,
} from './whatsapp.models.js';

const GRAPH_API_URL = 'https://graph.facebook.com/v25.0';
/** Longest wait for an answer of the API, then WhatsApp is unavailable. */
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * WhatsApp Cloud API client: thin wrapper over the Graph API, used by
 * WhatsAppStrategy. Every method throws `toWhatsAppError` of what it caught:
 * WhatsApp's errors become the module's (`whatsapp.errors.ts`), any other
 * goes up as is. Receiving is the webhook's (WhatsAppWebhookController).
 */
@Injectable()
export class WhatsAppClient {
  constructor(
    @Inject(whatsAppConfig.KEY) private readonly whatsAppConfig: WhatsAppConfig,
  ) {}

  /** Returns the id of the sent message (`wamid.…`). */
  async sendMessage(message: WhatsAppOutgoingMessage): Promise<string> {
    const content = message.buttons?.length
      ? {
          type: 'interactive',
          interactive: {
            type: 'button',
            body: { text: message.text },
            action: {
              buttons: message.buttons.map((button) => ({
                type: 'reply',
                reply: { id: button.id, title: button.label },
              })),
            },
          },
        }
      : { type: 'text', text: { body: message.text } };
    const response = await this.sendToNumber<WhatsAppSendResponse>({
      to: message.to,
      ...(message.replyToMessageId && {
        context: { message_id: message.replyToMessageId },
      }),
      ...content,
    });
    return response.messages[0].id;
  }

  /** Replaces our reaction on the message; `null` only removes it. */
  async react(
    to: string,
    messageId: string,
    emoji: string | null,
  ): Promise<void> {
    await this.sendToNumber({
      to,
      type: 'reaction',
      // an empty emoji removes the reaction
      reaction: { message_id: messageId, emoji: emoji ?? '' },
    });
  }

  /**
   * Marks the user's message as read and shows "typing…" for 25 s at most
   * (WhatsApp removes it when we answer). Cannot be kept longer: sent again
   * on the same message, it is accepted but not shown again (tried
   * 2026-12-08).
   */
  async showTyping(messageId: string): Promise<void> {
    await this.sendToNumber({
      status: 'read',
      message_id: messageId,
      typing_indicator: { type: 'text' },
    });
  }

  /** A received file: its URL first, then the file, both with our token. */
  async download(mediaId: string): Promise<Buffer> {
    const media = await this.request<WhatsAppMediaResponse>(
      `${GRAPH_API_URL}/${mediaId}`,
    );
    try {
      const response = await fetch(media.url, {
        headers: this.authorization(),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new WhatsAppApiError(response.status);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      throw toWhatsAppError(error);
    }
  }

  /** `POST /{phone-number-id}/messages`: everything we send goes there. */
  private sendToNumber<Response>(
    body: Record<string, unknown>,
  ): Promise<Response> {
    return this.request<Response>(
      `${GRAPH_API_URL}/${this.whatsAppConfig.phoneNumberId}/messages`,
      { messaging_product: 'whatsapp', ...body },
    );
  }

  /** A call to the Graph API: a POST with `body`, a GET without. */
  private async request<Response>(
    url: string,
    body?: Record<string, unknown>,
  ): Promise<Response> {
    try {
      const response = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: {
          ...this.authorization(),
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        // { error: { code, error_subcode, message… } }
        const answer = (await response.json().catch(() => ({}))) as {
          error?: { code?: number; error_subcode?: number };
        };
        throw new WhatsAppApiError(
          response.status,
          answer.error?.code,
          answer.error?.error_subcode,
        );
      }
      return (await response.json()) as Response;
    } catch (error) {
      throw toWhatsAppError(error);
    }
  }

  private authorization() {
    return { Authorization: `Bearer ${this.whatsAppConfig.accessToken}` };
  }
}
