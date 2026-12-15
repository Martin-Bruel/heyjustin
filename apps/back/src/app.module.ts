import { Module } from '@nestjs/common';
import { ConditionalModule, ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { CompaniesModule } from './companies/index.js';
import { appConfig } from './config/index.js';
import { LoggingModule } from './logging/index.js';
import { OnboardingModule } from './onboarding/index.js';
import { TicketsModule } from './tickets/index.js';

@Module({
  imports: [
    // reads .env into process.env; each module validates its own namespace
    // (ConfigModule.forFeature), appConfig is shared by everyone
    ConfigModule.forRoot({ isGlobal: true, load: [appConfig] }),
    LoggingModule,
    // in-process events between modules (@OnEvent): a module announces, the
    // one depending on it reacts, e.g. PENNYLANE_CONNECTED
    EventEmitterModule.forRoot(),
    // runs the @Cron jobs (bank matching), in memory: one app instance
    ScheduleModule.forRoot(),
    // creates the default company at startup when PENNYLANE_API_TOKEN is set
    CompaniesModule,
    TicketsModule,
    // saas only: an unknown WhatsApp number starts a trial (decision 033);
    // self-hosted, unknown senders stay ignored. A predicate, not the
    // variable's name (see MessagingModule)
    ConditionalModule.registerWhen(
      OnboardingModule,
      (env) => env.HEYJUSTIN_EDITION === 'saas',
    ),
  ],
})
export class AppModule {}
