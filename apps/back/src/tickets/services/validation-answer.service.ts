import { Injectable, Logger } from '@nestjs/common';
import { assignLogContext } from '../../logging/index.js';
import type { User } from '../../users/index.js';
import type { Ticket } from '../models/ticket.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { ImportTicketService } from './import-ticket.service.js';
import { MatchTicketsService } from './match-tickets.service.js';
import type { ValidationAnswer } from '../models/validation-button.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TicketReactionService } from './ticket-reaction.service.js';

/**
 * The user's answer to a recap: *Cancel* → CANCELLED, *Validate* → IMPORTING
 * then the Pennylane import. The recap is rewritten with the outcome, without
 * its buttons.
 *
 * One answer per ticket: the status change is saved only if the ticket still
 * awaits validation in the database, so a double click (or Validate then
 * Cancel) imports once and the second click is ignored.
 */
@Injectable()
export class ValidationAnswerService {
  private readonly logger = new Logger(ValidationAnswerService.name);

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly importTicketService: ImportTicketService,
    private readonly matchTicketsService: MatchTicketsService,
    private readonly ticketNotifierService: TicketNotifierService,
    private readonly ticketReactionService: TicketReactionService,
  ) {}

  async answer(
    sender: User,
    choice: ValidationAnswer,
    ticketId: string,
  ): Promise<void> {
    const ticket = await this.ticketRepository.findById(ticketId);
    if (!ticket || ticket.userId !== sender.id) {
      return this.logIgnoredClick('unknown_ticket');
    }
    assignLogContext({ ticketId: ticket.id });
    if (ticket.status !== 'AWAITING_VALIDATION') {
      return this.logIgnoredClick('already_answered', ticket.status);
    }

    if (choice === 'cancel') ticket.cancel();
    else ticket.startImport();

    // saved only if still AWAITING_VALIDATION: the other click of a double
    // click is ignored
    const statusBefore = 'AWAITING_VALIDATION';
    const saved = await this.ticketRepository.saveIfStatus(
      ticket,
      statusBefore,
    );
    if (!saved) {
      return this.logIgnoredClick('already_answered', statusBefore);
    }

    await this.ticketNotifierService.showAnswer(ticket);

    if (ticket.isImporting()) {
      try {
        await this.importTicketService.import(ticket);
      } finally {
        // even if the import threw: the recap must not stay "Importing…"
        await this.ticketNotifierService.showAnswer(ticket);
      }
      // the payment may be in the bank already: ✅ at once (never throws)
      await this.matchTicketsService.matchCompany(ticket.companyId);
    } else {
      // 🚫; the import syncs its own reaction (🕓 or ❌)
      await this.ticketReactionService.syncReaction(ticket);
    }
  }

  private logIgnoredClick(reason: string, status?: Ticket['status']): void {
    this.logger.log('Recap click ignored', {
      event: TICKET_LOG_EVENTS.clickIgnored,
      reason,
      status,
    });
  }
}
