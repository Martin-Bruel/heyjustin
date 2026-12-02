import { Injectable, Logger } from '@nestjs/common';
import {
  PennylaneApiError,
  PennylaneInvoicesService,
  PennylaneTransactionsService,
  type PennylaneInvoiceStatus,
  type PennylaneTransaction,
} from '../../pennylane/index.js';
import type { PendingMatchTicket } from '../models/ticket.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import type { ManualMatchingIssue } from '../models/ticket-state.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TicketReactionService } from './ticket-reaction.service.js';

/**
 * A ticket still unmatched this long after its import is left to the
 * accountant: a card payment reaches Pennylane within days.
 */
export const MANUAL_AFTER_DAYS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The pending tickets of a company, by what to do with them. */
interface SortedTickets {
  /** matched in Pennylane already (by the accountant, or Pennylane itself) */
  alreadyMatched: PendingMatchTicket[];
  /** to match by hand: invoice deleted or archived, or no match in time */
  outOfScope: { ticket: PendingMatchTicket; issue: ManualMatchingIssue }[];
  /** to try to match with a bank transaction */
  awaitingMatch: PendingMatchTicket[];
}

/**
 * Bank matching of a company's imported tickets (decision 016). One run:
 * sort the pending tickets against their Pennylane invoices, then handle each
 * group its own way. Run by the matching job and right after an import;
 * safe to run again: a ticket left PENDING_MATCH is taken by the next run.
 */
@Injectable()
export class MatchTicketsService {
  private readonly logger = new Logger(MatchTicketsService.name);
  /**
   * Companies being matched right now: a second run for one of them (the
   * job and an import at once) skips it. In memory: one app instance
   * (decision 016).
   */
  private readonly companiesBeingMatched = new Set<string>();

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly pennylaneInvoicesService: PennylaneInvoicesService,
    private readonly pennylaneTransactionsService: PennylaneTransactionsService,
    private readonly ticketNotifierService: TicketNotifierService,
    private readonly ticketReactionService: TicketReactionService,
  ) {}

  /**
   * Never throws: a Pennylane failure is retried next run, any other error
   * is logged as an incident.
   */
  async matchCompany(companyId: string): Promise<void> {
    if (this.companiesBeingMatched.has(companyId)) {
      this.logger.log('Bank matching skipped: running already', {
        event: TICKET_LOG_EVENTS.matchSkipped,
        companyId,
      });
      return;
    }
    this.companiesBeingMatched.add(companyId);
    try {
      const tickets = await this.ticketRepository.findPendingMatch(companyId);
      if (tickets.length === 0) return;
      const invoiceStatuses =
        await this.pennylaneInvoicesService.findInvoiceStatusByIds(
          companyId,
          tickets.map((ticket) => ticket.pennylaneInvoiceId),
        );

      const { alreadyMatched, outOfScope, awaitingMatch } = sortTickets(
        tickets,
        invoiceStatuses,
      );

      await this.recordAlreadyMatched(alreadyMatched);
      await this.recordOutOfScope(outOfScope);
      await this.matchAwaitingTickets(companyId, awaitingMatch);
    } catch (error) {
      if (error instanceof PennylaneApiError) {
        this.logger.warn('Bank matching failed, retried next run', {
          event: TICKET_LOG_EVENTS.matchFailed,
          companyId,
          ...error.toLogFields(),
        });
      } else {
        this.logger.error('Bank matching failed', error, {
          event: TICKET_LOG_EVENTS.matchFailed,
          companyId,
        });
      }
    } finally {
      this.companiesBeingMatched.delete(companyId);
    }
  }

  /** MATCHED, as Pennylane has them: nothing to write there. */
  private async recordAlreadyMatched(
    tickets: PendingMatchTicket[],
  ): Promise<void> {
    for (const ticket of tickets) {
      ticket.matchTransaction();
      await this.ticketRepository.save(ticket);
      await this.ticketReactionService.syncReaction(ticket);
    }
  }

  /**
   * MANUAL: the accountant matches them by hand in Pennylane; the user is
   * told why, and not to send them again.
   */
  private async recordOutOfScope(
    tickets: SortedTickets['outOfScope'],
  ): Promise<void> {
    for (const { ticket, issue } of tickets) {
      ticket.requireManualMatching(issue);
      await this.ticketRepository.save(ticket);
      await this.ticketNotifierService.reportIssue(ticket);
      await this.ticketReactionService.syncReaction(ticket);
    }
  }

  /**
   * Matches each ticket with the one bank transaction that fits it (decision
   * 016, simple on purpose); the others wait for the next run (MANUAL after
   * 10 days).
   */
  private async matchAwaitingTickets(
    companyId: string,
    tickets: PendingMatchTicket[],
  ): Promise<void> {
    if (tickets.length === 0) return;

    // The bank transactions of the receipts' days: one request per day, the
    // rule looks at the receipt's day only
    const transactions: PennylaneTransaction[] = [];
    for (const day of new Set(tickets.map((ticket) => ticket.issuedOnDay))) {
      transactions.push(
        ...(await this.pennylaneTransactionsService.listOn(companyId, day)),
      );
    }

    // The transactions each ticket fits: same day, a debit of exactly its
    // total in its currency, not matched with anything yet
    const fittingTransactionsByTicket = new Map(
      tickets.map((ticket) => {
        const { totalCents, currency } = ticket.invoiceDetails;
        const fittingTransactions = transactions.filter(
          (transaction) =>
            transaction.date === ticket.issuedOnDay &&
            transaction.currency === currency &&
            transaction.amountCents === -totalCents &&
            transaction.outstandingCents === totalCents,
        );
        return [ticket, fittingTransactions];
      }),
    );
    // How many tickets each transaction fits (two identical coffees)
    const ticketCountByTransactionId = new Map<number, number>();
    for (const fittingTransactions of fittingTransactionsByTicket.values()) {
      for (const { id } of fittingTransactions) {
        ticketCountByTransactionId.set(
          id,
          (ticketCountByTransactionId.get(id) ?? 0) + 1,
        );
      }
    }

    // Match a ticket only with its single fit, wanted by no other ticket: in
    // Pennylane, then here
    for (const [ticket, fittingTransactions] of fittingTransactionsByTicket) {
      const [transaction] = fittingTransactions;
      const isSingleFit =
        fittingTransactions.length === 1 &&
        ticketCountByTransactionId.get(transaction.id) === 1;
      if (!isSingleFit) continue;

      await this.pennylaneInvoicesService.matchTransaction(
        companyId,
        ticket.pennylaneInvoiceId,
        transaction.id,
      );
      ticket.matchTransaction();
      await this.ticketRepository.save(ticket);

      this.logger.log('Ticket matched with a bank transaction', {
        event: TICKET_LOG_EVENTS.matchSucceeded,
        ticketId: ticket.id,
        transactionId: transaction.id,
      });
      await this.ticketReactionService.syncReaction(ticket);
    }
  }
}

/**
 * Puts each pending ticket in one group, from its invoice in Pennylane and
 * the time since its import.
 */
function sortTickets(
  tickets: PendingMatchTicket[],
  invoiceStatuses: PennylaneInvoiceStatus[],
): SortedTickets {
  // one instant for all: every ticket is judged at the same time
  const now = new Date();
  const invoiceStatusById = new Map(
    invoiceStatuses.map((invoiceStatus) => [invoiceStatus.id, invoiceStatus]),
  );
  const sorted: SortedTickets = {
    alreadyMatched: [],
    outOfScope: [],
    awaitingMatch: [],
  };
  for (const ticket of tickets) {
    const invoiceStatus = invoiceStatusById.get(ticket.pennylaneInvoiceId);
    const waitedMs =
      now.getTime() - ticket.state.pennylaneInfo.importedAt.getTime();
    if (!invoiceStatus || invoiceStatus.archived) {
      sorted.outOfScope.push({ ticket, issue: 'invoice_not_in_pennylane' });
    } else if (invoiceStatus.reconciled) {
      sorted.alreadyMatched.push(ticket);
    } else if (waitedMs >= MANUAL_AFTER_DAYS * DAY_MS) {
      sorted.outOfScope.push({ ticket, issue: 'no_match_in_time' });
    } else {
      sorted.awaitingMatch.push(ticket);
    }
  }
  return sorted;
}
