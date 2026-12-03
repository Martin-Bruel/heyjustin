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
import { labelNamesSupplier } from '../utils/bank-label.util.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TicketReactionService } from './ticket-reaction.service.js';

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
 * Bank matching of a company's imported tickets (decisions 016, 022). One run:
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
   * 022, simple on purpose); the others wait for the next run (MANUAL 10
   * days after the due date).
   */
  private async matchAwaitingTickets(
    companyId: string,
    tickets: PendingMatchTicket[],
  ): Promise<void> {
    if (tickets.length === 0) return;

    // The bank transactions of every ticket's payment window: one request,
    // from the earliest start to the latest end
    // (not empty: checked above)
    const { from, to } = tickets
      .map((ticket) => ticket.paymentWindow)
      .reduce((all, window) => ({
        from: window.from < all.from ? window.from : all.from,
        to: window.to > all.to ? window.to : all.to,
      }));
    const transactions = await this.pennylaneTransactionsService.listBetween(
      companyId,
      from,
      to,
    );

    // The candidates of each ticket: in its window, a debit of exactly its
    // total in its currency, not matched with anything yet
    const candidatesByTicket = new Map(
      tickets.map((ticket) => {
        const { from, to } = ticket.paymentWindow;
        const { totalCents, currency } = ticket.invoiceDetails;
        const candidates = transactions.filter(
          (transaction) =>
            transaction.date >= from &&
            transaction.date <= to &&
            transaction.currency === currency &&
            transaction.amountCents === -totalCents &&
            transaction.outstandingCents === totalCents,
        );
        return [ticket, candidates];
      }),
    );

    // The transaction each ticket picks: the single candidate whose label
    // names its supplier, else the single candidate of its due date (a
    // receipt paid at the till, whose due date is its issue date; a direct
    // debit on its due date); none when it cannot tell
    const picks = new Map<
      PendingMatchTicket,
      { transaction: PennylaneTransaction; namesSupplier: boolean }
    >();
    for (const [ticket, candidates] of candidatesByTicket) {
      const naming = candidates.filter((transaction) =>
        labelNamesSupplier(
          transaction.label,
          ticket.invoiceDetails.supplier.name,
        ),
      );
      const ofDueDay = candidates.filter(
        (transaction) =>
          transaction.date.getTime() === ticket.invoiceDetails.dueOn.getTime(),
      );
      if (naming.length === 1) {
        picks.set(ticket, { transaction: naming[0], namesSupplier: true });
      } else if (ofDueDay.length === 1) {
        picks.set(ticket, { transaction: ofDueDay[0], namesSupplier: false });
      }
    }

    // How many tickets each transaction is a candidate of, and picked by
    // (two identical coffees)
    const countByTransactionId = (lists: PennylaneTransaction[][]) => {
      const counts = new Map<number, number>();
      for (const { id } of lists.flat()) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      return counts;
    };
    const candidateCounts = countByTransactionId([
      ...candidatesByTicket.values(),
    ]);
    const pickCounts = countByTransactionId(
      [...picks.values()].map(({ transaction }) => [transaction]),
    );

    // Match a ticket with its pick, unless another ticket picks it too, or
    // it is picked by date only and another ticket could be paid with it:
    // in Pennylane, then here
    const summary = {
      matched: 0,
      noCandidate: 0,
      // candidates, none named nor single on the due day
      undecided: 0,
      contested: 0,
    };
    for (const [ticket, candidates] of candidatesByTicket) {
      const pick = picks.get(ticket);
      if (!pick) {
        if (candidates.length === 0) summary.noCandidate++;
        else summary.undecided++;
        continue;
      }
      const { transaction, namesSupplier } = pick;
      const isUncontested =
        pickCounts.get(transaction.id) === 1 &&
        (namesSupplier || candidateCounts.get(transaction.id) === 1);
      if (!isUncontested) {
        summary.contested++;
        continue;
      }

      await this.pennylaneInvoicesService.matchTransaction(
        companyId,
        ticket.pennylaneInvoiceId,
        transaction.id,
      );
      ticket.matchTransaction();
      await this.ticketRepository.save(ticket);
      summary.matched++;

      this.logger.log('Ticket matched with a bank transaction', {
        event: TICKET_LOG_EVENTS.matchSucceeded,
        ticketId: ticket.id,
        transactionId: transaction.id,
        namesSupplier,
      });
      await this.ticketReactionService.syncReaction(ticket);
    }

    // why tickets wait, to see what a better rule would gain
    this.logger.log('Bank matching done', {
      event: TICKET_LOG_EVENTS.matchSummary,
      companyId,
      ...summary,
    });
  }
}

/**
 * Puts each pending ticket in one group, from its invoice in Pennylane and
 * the time since its due date or its import.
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
    if (!invoiceStatus || invoiceStatus.archived) {
      sorted.outOfScope.push({ ticket, issue: 'invoice_not_in_pennylane' });
    } else if (invoiceStatus.reconciled) {
      sorted.alreadyMatched.push(ticket);
    } else if (now >= ticket.manualMatchingAt) {
      sorted.outOfScope.push({ ticket, issue: 'no_match_in_time' });
    } else {
      sorted.awaitingMatch.push(ticket);
    }
  }
  return sorted;
}
