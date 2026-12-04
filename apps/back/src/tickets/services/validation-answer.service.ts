import { Injectable } from '@nestjs/common';
import { assignLogContext, Logger } from '../../logging/index.js';
import type { User } from '../../users/index.js';
import type { Ticket } from '../models/ticket.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { ImportTicketService } from './import-ticket.service.js';
import type { ValidationAnswer } from '../models/validation-button.js';
import { TicketReactionService } from './ticket-reaction.service.js';

/**
 * The user's answer to a recap: *Cancel* → CANCELLED 🚫, *Validate* →
 * IMPORTING then the Pennylane import, 📥 or ❌. The recap is never rewritten
 * (decision 023): its buttons stay, a later click is ignored.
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

    if (ticket.isImporting()) {
      // syncs its own reaction (📥 or ❌); the bank matching is left to the
      // job (decision 023)
      await this.importTicketService.import(ticket);
    } else {
      // 🚫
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
