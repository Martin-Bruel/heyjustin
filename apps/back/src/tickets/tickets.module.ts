import { Module } from '@nestjs/common';
import { ConditionalModule } from '@nestjs/config';
import { CompaniesModule } from '../companies/index.js';
import { MessagingModule } from '../messaging/index.js';
import { OnboardingModule } from '../onboarding/index.js';
import { PennylaneModule } from '../pennylane/index.js';
import { PrismaModule } from '../prisma/index.js';
import { ReceiptsModule } from '../receipts/index.js';
import { UsersModule } from '../users/index.js';
import { TicketClickHandler } from './handlers/ticket-click.handler.js';
import { PennylaneConnectedHandler } from './handlers/pennylane-connected.handler.js';
import { TicketMessageHandler } from './handlers/ticket-message.handler.js';
import { TicketMatchingJob } from './jobs/ticket-matching.job.js';
import { TicketRepository } from './repositories/ticket.repository.js';
import { ImportTicketService } from './services/import-ticket.service.js';
import { MatchTicketsService } from './services/match-tickets.service.js';
import { SendSummaryService } from './services/send-summary.service.js';
import { ReceiveTicketService } from './services/receive-ticket.service.js';
import { TicketNotifierService } from './services/ticket-notifier.service.js';
import { TicketReactionService } from './services/ticket-reaction.service.js';
import { ValidationAnswerService } from './services/validation-answer.service.js';

/**
 * Tickets: from a receipt received on any channel to its bank match in Pennylane.
 *
 * Dependencies only go outward: tickets imports users, messaging, receipts,
 * companies, pennylane, Prisma and, in saas, onboarding; none of them may
 * import TicketsModule back. Every dependency is used
 * directly (no port/adapter): Prisma abstracts the database, messaging the
 * chat apps, receipts the reading of a receipt (through ai), pennylane the
 * accounting API (with the company's token, from companies).
 *
 * Onboarding (saas) tells it a company connected Pennylane with an event
 * (PENNYLANE_CONNECTED), handled by PennylaneConnectedHandler.
 */
@Module({
  imports: [
    PrismaModule,
    UsersModule,
    MessagingModule,
    ReceiptsModule,
    CompaniesModule,
    PennylaneModule,
    // saas only: the links to connect Pennylane sent with a receipt's
    // preview (decision 034); self-hosted, a company without a token cannot
    // connect from the conversation
    ConditionalModule.registerWhen(
      OnboardingModule,
      (env) => env.HEYJUSTIN_EDITION === 'saas',
    ),
  ],
  providers: [
    // handlers: entry points into tickets (messages and clicks from every channel)
    TicketMessageHandler,
    TicketClickHandler,
    // a company connected Pennylane (saas): its waiting receipt goes on
    PennylaneConnectedHandler,
    // jobs: scheduled entry points
    TicketMatchingJob,

    // services
    ReceiveTicketService,
    ValidationAnswerService,
    ImportTicketService,
    MatchTicketsService,
    SendSummaryService,
    TicketReactionService,
    TicketNotifierService,

    // persistence
    TicketRepository,
  ],
})
export class TicketsModule {}
