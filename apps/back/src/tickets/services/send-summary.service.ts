import { Injectable, Logger } from '@nestjs/common';
import { type User, UserRepository } from '../../users/index.js';
import { addDays } from '../../utils/index.js';
import type { SourceMessage } from '../models/source-message.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { TicketNotifierService } from './ticket-notifier.service.js';

/** How far back a summary goes, without a more recent one. */
const SUMMARY_MAX_DAYS = 30;

/**
 * The `summary` command: every change of the user's tickets since their last
 * summary, 30 days at most. The only way to learn what became of a ticket
 * after its import: nothing is sent unasked (decision 023).
 */
@Injectable()
export class SendSummaryService {
  private readonly logger = new Logger(SendSummaryService.name);

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly userRepository: UserRepository,
    private readonly ticketNotifierService: TicketNotifierService,
  ) {}

  /** Never throws for the messaging app: a summary not sent is logged. */
  async send(sender: User, command: SourceMessage): Promise<void> {
    const now = new Date();
    const lastSummaryAt = await this.userRepository.findLastSummaryAt(
      sender.id,
    );
    const oldestSince = addDays(now, -SUMMARY_MAX_DAYS);
    const since = oldestSince > lastSummaryAt ? oldestSince : lastSummaryAt;
    const tickets = await this.ticketRepository.findChangedSince(
      sender.id,
      since,
    );

    try {
      await this.ticketNotifierService.sendSummary(
        command,
        sender,
        tickets,
        since,
      );
    } catch (error) {
      this.logger.warn('Summary not sent', {
        event: TICKET_LOG_EVENTS.summaryNotSent,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    // told: the next summary starts here
    await this.userRepository.saveLastSummaryAt(sender.id, now);
    this.logger.log('Summary sent', {
      event: TICKET_LOG_EVENTS.summarySent,
      ticketCount: tickets.length,
    });
  }
}
