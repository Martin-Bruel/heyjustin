import { Injectable, Logger } from '@nestjs/common';
import { MessagingGateway } from '../../messaging/index.js';
import { type User, UserRepository } from '../../users/index.js';
import { TicketRecipientUnavailableError } from '../errors/ticket-recipient-unavailable.error.js';
import type { InvoiceDetails } from '../models/invoice-details.js';
import type { Reaction } from '../models/reaction.js';
import type { SourceMessage } from '../models/source-message.js';
import type { Ticket } from '../models/ticket.js';
import { ValidationButton } from '../models/validation-button.js';
import {
  EMOJI_BY_REACTION,
  formatAnsweredRecap,
  formatOneReceiptPerMessage,
  formatManualMatching,
  formatProcessingFailure,
  formatUnsupportedFile,
  formatValidationRecap,
} from './ticket-messages.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';

/**
 * Tells the user about their ticket, on the channel the ticket came from.
 * Calls MessagingGateway directly (an internal module with a generic API):
 * this service only turns ticket concepts into messages.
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
      recipientId: await this.recipientOf(ticket),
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
          recipientId: await this.recipientOf(ticket),
          messageId: ticket.source.messageId,
        },
        signal,
      );
    } catch (error) {
      this.logger.warn('Processing indicator not shown', {
        event: TICKET_LOG_EVENTS.processingNotShown,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Tells the user, as a reply to their message, the issue of a FAILED
   * (send it again) or MANUAL (matched by hand) ticket; nothing for another
   * status. Best-effort, never throws: the reaction still shows it.
   */
  async reportIssue(ticket: Ticket): Promise<void> {
    const { state } = ticket;
    let text: string;
    if (state.status === 'FAILED') text = formatProcessingFailure(state.issue);
    else if (state.status === 'MANUAL')
      text = formatManualMatching(state.issue);
    else return;
    try {
      await this.messagingGateway.send({
        channel: ticket.source.channel,
        recipientId: await this.recipientOf(ticket),
        text,
        replyToMessageId: ticket.source.messageId,
      });
    } catch (error) {
      this.logger.warn('Issue not reported', {
        event: TICKET_LOG_EVENTS.issueNotReported,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * Sends the recap as a reply to the user's message, with validate/cancel
   * buttons. Returns the recap's message id. Throws when it cannot be sent:
   * without a recap the ticket could never be answered.
   */
  async requestValidation(
    ticket: Ticket,
    invoiceDetails: InvoiceDetails,
  ): Promise<string> {
    const recapMessageId = await this.messagingGateway.send({
      channel: ticket.source.channel,
      recipientId: await this.recipientOf(ticket),
      text: formatValidationRecap(invoiceDetails),
      replyToMessageId: ticket.source.messageId,
      buttons: ValidationButton.recapButtons(ticket.id),
    });
    this.logger.log('Validation requested', {
      event: TICKET_LOG_EVENTS.validationRequested,
    });
    return recapMessageId;
  }

  /**
   * Rewrites the recap with what became of the ticket, without its buttons.
   * Does nothing while the ticket still awaits an answer, or without a
   * recorded recap. Best-effort, never throws: the ticket is saved already,
   * a recap left with its buttons only leads to ignored clicks.
   */
  async showAnswer(ticket: Ticket): Promise<void> {
    const text = formatAnsweredRecap(ticket.state);
    const { recapMessageId } = ticket;
    if (!text || !recapMessageId) return;
    try {
      await this.messagingGateway.edit({
        channel: ticket.source.channel,
        recipientId: await this.recipientOf(ticket),
        messageId: recapMessageId,
        text,
      });
    } catch (error) {
      this.logger.warn('Recap not updated', {
        event: TICKET_LOG_EVENTS.recapUpdateFailed,
        error: error instanceof Error ? error.message : String(error),
      });
    }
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
        text: formatUnsupportedFile(),
        replyToMessageId: source.messageId,
      });
    } catch (error) {
      this.logReplyNotSent(error);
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
        text: formatOneReceiptPerMessage(fileCount),
        replyToMessageId: source.messageId,
      });
    } catch (error) {
      this.logReplyNotSent(error);
    }
  }

  private logReplyNotSent(error: unknown): void {
    this.logger.warn('Reply not sent', {
      event: TICKET_LOG_EVENTS.replyNotSent,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  private async recipientOf(ticket: Ticket): Promise<string> {
    const user = await this.userRepository.findById(ticket.userId);
    if (!user) {
      throw new TicketRecipientUnavailableError(ticket.id, 'user not found');
    }
    // a user has one channel: if it changed, the original message is out of reach
    if (user.channel !== ticket.source.channel) {
      throw new TicketRecipientUnavailableError(
        ticket.id,
        `user moved from ${ticket.source.channel} to ${user.channel}`,
      );
    }
    return user.externalId;
  }
}
