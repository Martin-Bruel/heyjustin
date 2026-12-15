import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CompaniesModule } from '../companies/index.js';
import { MessagingModule } from '../messaging/index.js';
import { PennylaneModule } from '../pennylane/index.js';
import { PrismaModule } from '../prisma/index.js';
import { UsersModule } from '../users/index.js';
import { PennylaneConnectionController } from './controllers/pennylane-connection.controller.js';
import { OnboardingMessageHandler } from './handlers/onboarding-message.handler.js';
import { onboardingConfig } from './onboarding.config.js';
import { ConnectionLinkRepository } from './repositories/connection-link.repository.js';
import { ConnectPennylaneService } from './services/connect-pennylane.service.js';
import { CreateConnectionLinkService } from './services/create-connection-link.service.js';
import { StartTrialService } from './services/start-trial.service.js';

/**
 * Onboarding (saas edition only, decisions 033 and 034): a message from an
 * unknown WhatsApp number starts a trial; its receipts wait, previewed, until
 * the company connects Pennylane from the link sent with them.
 *
 * It subscribes to UserMessagesService (onUnknownSender), and announces a
 * connection (PENNYLANE_CONNECTED) for tickets to read the waiting receipt
 * again. Tickets imports it, in saas only, for the connection links;
 * onboarding never imports tickets.
 */
@Module({
  imports: [
    ConfigModule.forFeature(onboardingConfig),
    PrismaModule,
    UsersModule,
    MessagingModule,
    CompaniesModule,
    PennylaneModule,
  ],
  controllers: [PennylaneConnectionController],
  providers: [
    // entry point: the messages of unknown senders
    OnboardingMessageHandler,
    StartTrialService,
    CreateConnectionLinkService,
    ConnectPennylaneService,
    ConnectionLinkRepository,
  ],
  // for tickets, which sends the links with a receipt's preview
  exports: [CreateConnectionLinkService],
})
export class OnboardingModule {}
