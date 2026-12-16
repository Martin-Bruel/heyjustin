import { Injectable } from '@nestjs/common';
import { assignLogContext, Logger } from '../../logging/index.js';
import {
  type IncomingMessage,
  MessagingGateway,
} from '../../messaging/index.js';
import { type User, UserRepository } from '../../users/index.js';
import { welcomeMessage } from '../messages/welcome.message.js';
import { ONBOARDING_LOG_EVENTS } from '../onboarding-log-events.js';

/**
 * Starts the trial of an unknown sender (decision 033): a company of their
 * own and its user, the account being their identity on the channel (no
 * email, no password). Pennylane is connected later, from the link sent
 * with the preview of their first receipt (decision 034).
 */
@Injectable()
export class StartTrialService {
  private readonly logger = new Logger(StartTrialService.name);

  constructor(
    private readonly userRepository: UserRepository,
    private readonly messagingGateway: MessagingGateway,
  ) {}

  /**
   * Registers the sender of `message`, and greets them when it carries no
   * file (a receipt gets its recap instead). Gives the user: the new one, or
   * the one their other first message, received at the same time,
   * registered meanwhile (that flow greets them).
   */
  async start(message: IncomingMessage): Promise<User | null> {
    const user = await this.userRepository.createWithCompany(
      message.channel,
      message.senderId,
    );
    if (!user) {
      return this.userRepository.findByIdentity(
        message.channel,
        message.senderId,
      );
    }

    // every following log of the flow carries the new ids
    assignLogContext({ userId: user.id, companyId: user.companyId });
    const hasFile = message.attachments.length > 0;
    this.logger.log('Trial started', ONBOARDING_LOG_EVENTS.trialStarted, {
      withFile: hasFile,
    });

    if (hasFile) return user;

    // the welcome, best-effort: without it, they can still send a receipt
    try {
      await this.messagingGateway.send({
        channel: user.channel,
        recipientId: user.externalId,
        text: welcomeMessage(user.language),
      });
    } catch (error) {
      this.logger.failure(
        'Welcome not sent',
        ONBOARDING_LOG_EVENTS.welcomeNotSent,
        error,
      );
    }
    return user;
  }
}
