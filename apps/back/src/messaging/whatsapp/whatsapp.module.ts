import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { WhatsAppClient } from './whatsapp.client.js';
import { whatsAppConfig } from './whatsapp.config.js';
import { WhatsAppSignatureGuard } from './whatsapp-signature.guard.js';
import { WhatsAppStrategy } from './whatsapp.strategy.js';
import { WhatsAppWebhookController } from './whatsapp-webhook.controller.js';

/**
 * The WhatsApp channel (Cloud API). Loaded by MessagingModule only when
 * WHATSAPP_ACCESS_TOKEN is set: otherwise no webhook route, no config
 * validation.
 */
@Module({
  imports: [ConfigModule.forFeature(whatsAppConfig)],
  controllers: [WhatsAppWebhookController],
  providers: [WhatsAppClient, WhatsAppSignatureGuard, WhatsAppStrategy],
  exports: [WhatsAppStrategy],
})
export class WhatsAppModule {}
