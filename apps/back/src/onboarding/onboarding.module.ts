import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/index.js';
import { UsersModule } from '../users/index.js';
import { OnboardingMessageHandler } from './handlers/onboarding-message.handler.js';
import { StartTrialService } from './services/start-trial.service.js';

/**
 * Onboarding (saas edition only, decision 033): a message from an unknown
 * WhatsApp number starts a trial, then goes on like any user's.
 *
 * Imports users (it registers people) and messaging (the welcome); nothing
 * imports it back: it subscribes to UserMessagesService.onUnknownSender().
 */
@Module({
  imports: [UsersModule, MessagingModule],
  providers: [OnboardingMessageHandler, StartTrialService],
})
export class OnboardingModule {}
