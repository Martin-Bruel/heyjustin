import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { IncomingMessage } from '../../messaging/index.js';
import { type User, UserMessagesService } from '../../users/index.js';
import { StartTrialService } from '../services/start-trial.service.js';

/**
 * Entry point of onboarding: the messages of unknown senders, which
 * UserMessagesService hands here instead of dropping them.
 */
@Injectable()
export class OnboardingMessageHandler implements OnModuleInit {
  constructor(
    private readonly userMessagesService: UserMessagesService,
    private readonly startTrialService: StartTrialService,
  ) {}

  onModuleInit() {
    this.userMessagesService.onUnknownSender((message) => this.handle(message));
  }

  /**
   * A trial on WhatsApp only (decision 033): the phone number is the
   * account, proven by the message itself. Elsewhere (Discord), the sender
   * stays unknown and their message is dropped.
   */
  async handle(message: IncomingMessage): Promise<User | null> {
    if (message.channel !== 'WHATSAPP') return null;
    return this.startTrialService.start(message);
  }
}
