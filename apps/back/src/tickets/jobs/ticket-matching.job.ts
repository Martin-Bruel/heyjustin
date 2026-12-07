import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  Logger,
  runInChildLogContext,
  runInLogContext,
} from '../../logging/index.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { MatchTicketsService } from '../services/match-tickets.service.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';

/**
 * Every 3 hours, one attempt of bank matching for every PENDING_MATCH
 * ticket, company by company (one Pennylane token each). In memory: one
 * instance of the app runs it (decision 016); a run still going when the
 * next one starts makes it skip.
 */
@Injectable()
export class TicketMatchingJob {
  private readonly logger = new Logger(TicketMatchingJob.name);
  private isRunning = false;

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly matchTicketsService: MatchTicketsService,
  ) {}

  @Cron(CronExpression.EVERY_3_HOURS, { name: 'ticket-matching' })
  async run(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn(
        'Bank matching run skipped: the previous one is running',
        TICKET_LOG_EVENTS.matchingRunSkipped,
      );
      return;
    }
    this.isRunning = true;
    try {
      await runInLogContext(
        { type: 'job', job: 'ticket-matching', runId: randomUUID() },
        () => this.matchAll(),
      );
    } finally {
      this.isRunning = false;
    }
  }

  private async matchAll(): Promise<void> {
    const startedAt = Date.now();
    const companyIds =
      await this.ticketRepository.findCompaniesWithPendingMatch();
    for (const companyId of companyIds) {
      // every log of this company carries it
      await runInChildLogContext({ companyId }, () =>
        this.matchTicketsService.matchCompany(companyId),
      );
    }
    this.logger.log(
      'Bank matching run done',
      TICKET_LOG_EVENTS.matchingRunDone,
      {
        companies: companyIds.length,
        durationMs: Date.now() - startedAt,
      },
    );
  }
}
