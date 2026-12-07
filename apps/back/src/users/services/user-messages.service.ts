import { Injectable } from '@nestjs/common';
import { assignLogContext, Logger } from '../../logging/index.js';
import {
  type ButtonClick,
  type IncomingMessage,
  MessagingGateway,
} from '../../messaging/index.js';
import type { User } from '../models/user.js';
import { UserRepository } from '../repositories/user.repository.js';
import { USER_LOG_EVENTS } from '../user-log-events.js';

export type UserMessageHandler = (
  message: IncomingMessage,
  sender: User,
) => Promise<void>;

export type UserClickHandler = (
  click: ButtonClick,
  sender: User,
) => Promise<void>;

/**
 * Messages from registered users, with their sender already identified.
 * The single place where unknown senders are dropped: business modules
 * subscribe here instead of MessagingGateway.onMessage().
 *
 * Messaging stays a plain transport (it does not know users), so a future
 * module answering unknown senders (e.g. onboarding) can still subscribe to
 * the gateway directly.
 */
@Injectable()
export class UserMessagesService {
  private readonly logger = new Logger(UserMessagesService.name);

  constructor(
    private readonly messagingGateway: MessagingGateway,
    private readonly userRepository: UserRepository,
  ) {}

  onUserMessage(handler: UserMessageHandler): void {
    this.messagingGateway.onMessage(async (message) => {
      const sender = await this.userRepository.findByIdentity(
        message.channel,
        message.senderId,
      );
      if (!sender) return this.logUnknownSender(message.senderId);
      // every following log of the flow carries the sender's ids
      assignLogContext({ userId: sender.id, companyId: sender.companyId });
      await handler(message, sender);
    });
  }

  /** Clicks on our buttons, by registered users only. */
  onUserClick(handler: UserClickHandler): void {
    this.messagingGateway.onButtonClick(async (click) => {
      const sender = await this.userRepository.findByIdentity(
        click.channel,
        click.senderId,
      );
      if (!sender) return this.logUnknownSender(click.senderId);
      // every following log of the flow carries the sender's ids
      assignLogContext({ userId: sender.id, companyId: sender.companyId });
      await handler(click, sender);
    });
  }

  /**
   * Only the last 4 digits (phone number, Discord id): enough to spot an
   * insisting stranger in the logs, not to know who it is.
   */
  private logUnknownSender(senderId: string): void {
    this.logger.log(
      'Message from an unknown sender ignored',
      USER_LOG_EVENTS.unknownSender,
      {
        senderIdLast4: senderId.slice(-4),
      },
    );
  }
}
