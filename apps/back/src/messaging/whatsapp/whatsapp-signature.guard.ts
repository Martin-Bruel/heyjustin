import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { Logger } from '../../logging/index.js';
import { MESSAGING_LOG_EVENTS } from '../messaging-log-events.js';
import { type WhatsAppConfig, whatsAppConfig } from './whatsapp.config.js';

/**
 * Lets a webhook notification through only when Meta signed it: the
 * `X-Hub-Signature-256` header is the HMAC-SHA256 of the raw body with our
 * app secret (`rawBody: true` in main.ts). Anyone can call the public URL:
 * without it, anyone could send us messages in a user's name.
 */
@Injectable()
export class WhatsAppSignatureGuard implements CanActivate {
  private readonly logger = new Logger(WhatsAppSignatureGuard.name);

  constructor(
    @Inject(whatsAppConfig.KEY) private readonly whatsAppConfig: WhatsAppConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<RawBodyRequest<Request>>();
    const signature = request.header('x-hub-signature-256') ?? '';
    const digest = createHmac('sha256', this.whatsAppConfig.appSecret)
      .update(request.rawBody ?? '')
      .digest('hex');
    const expected = `sha256=${digest}`;
    const isSigned =
      signature.length === expected.length &&
      timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    if (!isSigned) {
      this.logger.warn(
        'WhatsApp webhook signature invalid, refused',
        MESSAGING_LOG_EVENTS.webhookRejected,
        { channel: 'WHATSAPP', hasSignature: signature !== '' },
      );
    }
    return isSigned;
  }
}
