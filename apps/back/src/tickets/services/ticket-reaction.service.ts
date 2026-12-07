import { Injectable } from '@nestjs/common';
import { Logger } from '../../logging/index.js';
import type { Reaction } from '../models/reaction.js';
import type { Ticket } from '../models/ticket.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';

/**
 * Brings the reaction shown on the channel in line with the ticket status.
 *
 * Call it after a transition has been saved. Best-effort: if the channel
 * fails, it logs it (a warning, or an incident for an unknown error) and the
 * ticket stays saved with its outdated reaction, so a retry (or a job scanning outdated tickets) can run this
 * again safely: it does nothing when the reaction is already right.
 */
@Injectable()
export class TicketReactionService {
  private readonly logger = new Logger(TicketReactionService.name);

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly ticketNotifierService: TicketNotifierService,
  ) {}

  async syncReaction(ticket: Ticket): Promise<void> {
    if (!ticket.isReactionOutdated) return;
    const reaction = ticket.expectedReaction;
    try {
      await this.ticketNotifierService.showReaction(ticket, reaction);
    } catch (error) {
      this.logger.failure(
        'Reaction not updated',
        TICKET_LOG_EVENTS.reactionNotUpdated,
        error,
        { ticketId: ticket.id },
      );
      return;
    }
    await this.recordDisplayedReaction(ticket, reaction);
  }

  /** Saved once shown: an outdated reaction is shown again on the next sync. */
  private async recordDisplayedReaction(
    ticket: Ticket,
    reaction: Reaction | null,
  ): Promise<void> {
    ticket.markReactionAsDisplayed(reaction);
    await this.ticketRepository.save(ticket);
    this.logger.debug('Reaction updated', {
      event: TICKET_LOG_EVENTS.reactionUpdated,
      reaction,
    });
  }
}
