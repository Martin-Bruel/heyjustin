import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { type WhatsAppConfig, whatsAppConfig } from './whatsapp.config.js';
import { WhatsAppSignatureGuard } from './whatsapp-signature.guard.js';
import { WhatsAppStrategy } from './whatsapp.strategy.js';

/**
 * Meta's webhook: the URL given to Meta is `https://<host>/webhooks/whatsapp`,
 * with WHATSAPP_VERIFY_TOKEN as its verify token.
 */
@Controller('webhooks/whatsapp')
export class WhatsAppWebhookController {
  constructor(
    private readonly whatsAppStrategy: WhatsAppStrategy,
    @Inject(whatsAppConfig.KEY) private readonly whatsAppConfig: WhatsAppConfig,
  ) {}

  /** Meta checks the URL once, when it is saved: we echo its challenge. */
  @Get()
  @Header('Content-Type', 'text/plain')
  verify(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') verifyToken: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
  ): string {
    if (
      mode !== 'subscribe' ||
      verifyToken !== this.whatsAppConfig.verifyToken ||
      challenge === undefined
    ) {
      throw new ForbiddenException();
    }
    return challenge;
  }

  /**
   * Answers 200 at once, then processes: Meta sends again a notification
   * not answered in time (a message already received is ignored by tickets).
   */
  @Post()
  @HttpCode(200)
  @UseGuards(WhatsAppSignatureGuard)
  receive(@Body() notification: unknown): void {
    this.whatsAppStrategy.receive(notification);
  }
}
