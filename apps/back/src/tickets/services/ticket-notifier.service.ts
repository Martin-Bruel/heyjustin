import { Injectable } from '@nestjs/common';
import { Logger } from '../../logging/index.js';
import { MessagingGateway } from '../../messaging/index.js';
import { type User, UserRepository } from '../../users/index.js';
import {
  TicketUserMovedError,
  TicketUserNotFoundError,
} from '../errors/ticket-recipient-unavailable.error.js';
import type { InvoiceDetails } from '../models/invoice-details.js';
import type { Reaction } from '../models/reaction.js';
import type { SourceMessage } from '../models/source-message.js';
import type { Ticket } from '../models/ticket.js';
import { previewMessage } from '../messages/preview.message.js';
import { EMOJI_BY_REACTION } from '../messages/reaction-emoji.js';
import { recapButtons, recapMessage } from '../messages/recap.message.js';
import {
  processingFailureMessage,
  severalFilesMessage,
  unsupportedFileMessage,
} from '../messages/rejection.message.js';
import { summaryMessage } from '../messages/summary.message.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';

/**
 * Tells the user about their ticket, on the channel the ticket came from, in
 * their language. Calls MessagingGateway directly (an internal module with a
 * generic API): this service only turns ticket concepts into messages.
 */
@Injectable()
export class TicketNotifierService {
  private readonly logger = new Logger(TicketNotifierService.name);

  constructor(
    private readonly messagingGateway: MessagingGateway,
    private readonly userRepository: UserRepository,
  ) {}

  /** Puts `reaction` on the user's original message. `null` removes ours. */
  async showReaction(ticket: Ticket, reaction: Reaction | null): Promise<void> {
    await this.messagingGateway.react({
      channel: ticket.source.channel,
      recipientId: (await this.recipientOf(ticket)).externalId,
      messageId: ticket.source.messageId,
      emoji: reaction ? EMOJI_BY_REACTION[reaction] : null,
    });
  }

  /**
   * Shows that the user's receipt is being processed (Discord: "is
   * typing…") until `signal` aborts or our next message (Discord still shows
   * it up to 10 s). Best-effort, never throws: without the indicator, the
   * recap still comes.
   */
  async showProcessing(ticket: Ticket, signal: AbortSignal): Promise<void> {
    try {
      await this.messagingGateway.showProcessing(
        {
          channel: ticket.source.channel,
          recipientId: (await this.recipientOf(ticket)).externalId,
          messageId: ticket.source.messageId,
        },
        signal,
      );
    } catch (error) {
      this.logger.failure(
        'Processing indicator not shown',
        TICKET_LOG_EVENTS.processingNotShown,
        error,
      );
    }
  }

  /**
   * Tells the user, as a reply to their message, why their receipt could not
   * be read (send it again); nothing for another status. Only while they
   * wait for the recap (decision 023). Best-effort, never throws: the
   * reaction still shows it.
   */
  async reportFailure(ticket: Ticket): Promise<void> {
    const { state } = ticket;
    if (state.status !== 'FAILED') return;
    try {
      const user = await this.recipientOf(ticket);
      await this.messagingGateway.send({
        channel: ticket.source.channel,
        recipientId: user.externalId,
        text: processingFailureMessage(state.errorCode, user.language),
        replyToMessageId: ticket.source.messageId,
      });
    } catch (error) {
      this.logger.failure(
        'Failure not reported',
        TICKET_LOG_EVENTS.failureNotReported,
        error,
      );
    }
  }

  /**
   * Sends the recap as a reply to the user's message, with validate/cancel
   * buttons. Never rewritten (decision 023). Throws when it cannot be sent:
   * without a recap the ticket could never be answered.
   */
  async requestValidation(
    ticket: Ticket,
    invoiceDetails: InvoiceDetails,
  ): Promise<void> {
    const user = await this.recipientOf(ticket);
    await this.messagingGateway.send({
      channel: ticket.source.channel,
      recipientId: user.externalId,
      text: recapMessage(invoiceDetails, user.language),
      replyToMessageId: ticket.source.messageId,
      buttons: recapButtons(ticket.id, user.language),
    });
    this.logger.log(
      'Validation requested',
      TICKET_LOG_EVENTS.validationRequested,
    );
  }

  /**
   * Sends what was read, as a reply to the user's message, with the link to
   * connect Pennylane (decision 034). Throws when it cannot be sent: without
   * the link the company could never connect from it.
   */
  async sendPreview(
    ticket: Ticket,
    invoiceDetails: InvoiceDetails,
    connectionLink: string,
  ): Promise<void> {
    const user = await this.recipientOf(ticket);
    await this.messagingGateway.send({
      channel: ticket.source.channel,
      recipientId: user.externalId,
      text: previewMessage(invoiceDetails, connectionLink, user.language),
      replyToMessageId: ticket.source.messageId,
    });
  }

  /**
   * Sends the summary of the user's tickets changed `since`, as a reply to
   * their command. Throws when it cannot be sent: the period is then not
   * counted as told.
   */
  async sendSummary(
    command: SourceMessage,
    sender: User,
    tickets: Ticket[],
    since: Date,
  ): Promise<void> {
    await this.messagingGateway.send({
      channel: command.channel,
      recipientId: sender.externalId,
      text: summaryMessage(tickets, since, sender.language),
      replyToMessageId: command.messageId,
    });
  }

  /**
   * Asks the user to send the receipt in a format Pennylane accepts.
   * Best-effort, never throws: nothing was created for this message.
   */
  async askSupportedFile(source: SourceMessage, sender: User): Promise<void> {
    try {
      await this.messagingGateway.send({
        channel: source.channel,
        recipientId: sender.externalId,
        text: unsupportedFileMessage(sender.language),
        replyToMessageId: source.messageId,
      });
    } catch (error) {
      this.logger.failure(
        'Reply not sent',
        TICKET_LOG_EVENTS.replyNotSent,
        error,
      );
    }
  }

  /**
   * Asks the user to send one receipt per message (theirs had several
   * files). Best-effort, never throws: nothing was created for this message.
   */
  async askOneReceiptPerMessage(
    source: SourceMessage,
    sender: User,
    fileCount: number,
  ): Promise<void> {
    try {
      await this.messagingGateway.send({
        channel: source.channel,
        recipientId: sender.externalId,
        text: severalFilesMessage(fileCount, sender.language),
        replyToMessageId: source.messageId,
      });
    } catch (error) {
      this.logger.failure(
        'Reply not sent',
        TICKET_LOG_EVENTS.replyNotSent,
        error,
      );
    }
  }

  /** The ticket's user, still on the channel the ticket came from. */
  private async recipientOf(ticket: Ticket): Promise<User> {
    const user = await this.userRepository.findById(ticket.userId);
    if (!user) throw new TicketUserNotFoundError();
    // a user has one channel: if it changed, the original message is out of reach
    if (user.channel !== ticket.source.channel)
      throw new TicketUserMovedError();
    return user;
  }
}
