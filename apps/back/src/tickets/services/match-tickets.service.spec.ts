import { Logger } from '@nestjs/common';
import { MessagingGateway } from '../../messaging/index.js';
import {
  PennylaneApiError,
  type PennylaneTransaction,
} from '../../pennylane/index.js';
import { InvoiceDetails } from '../models/invoice-details.js';
import type { User } from '../../users/index.js';
import { PennylaneInfo } from '../models/pennylane-info.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import { TicketFile } from '../models/ticket-file.js';
import { RecordingStrategy } from '../../../test/fakes/messaging.fake.js';
import { fakePennylane } from '../../../test/fakes/pennylane.fake.js';
import { inMemoryTickets } from '../../../test/fakes/tickets.fake.js';
import { fakeUsers } from '../../../test/fakes/users.fake.js';
import { MatchTicketsService } from './match-tickets.service.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TicketReactionService } from './ticket-reaction.service.js';

const alice: User = {
  id: 'u1',
  companyId: 'c1',
  channel: 'DISCORD',
  externalId: 'discord-alice',
};

const NOW = new Date('2026-11-30T12:00:00Z');
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

const debit = (
  overrides: Partial<PennylaneTransaction> = {},
): PennylaneTransaction => ({
  id: 500,
  date: new Date('2026-11-20'),
  amountCents: -1200,
  currency: 'EUR',
  label: 'CB EASYJET',
  outstandingCents: 1200,
  ...overrides,
});

/**
 * An imported ticket, 🕓 shown, its invoice `invoiceId` in Pennylane: by
 * default an easyJet receipt of 2026-11-20, paid at once.
 */
function pendingTicket(
  id: string,
  options: {
    invoiceId?: number;
    importedAt?: Date;
    totalCents?: number;
    supplierName?: string;
    issuedOn?: string;
    dueOn?: string;
  } = {},
): Ticket {
  const issuedOn = options.issuedOn ?? '2026-11-20';
  const ticket = Ticket.create({
    id,
    companyId: 'c1',
    userId: alice.id,
    source: new SourceMessage('DISCORD', `m-${id}`),
  });
  ticket.recordInvoiceDetails(
    new InvoiceDetails({
      supplier: {
        pennylaneId: 7,
        name: options.supplierName ?? 'easyJet',
        vatNumber: null,
        registrationNumber: null,
      },
      issuedOn: new Date(issuedOn),
      dueOn: new Date(options.dueOn ?? issuedOn),
      totalCents: options.totalCents ?? 1200,
      vatCents: 200,
      vatRateBasisPoints: 2000,
      currency: 'EUR',
    }),
  );
  ticket.startImport();
  ticket.recordPennylaneImport(
    new PennylaneInfo(
      7,
      options.invoiceId ?? 20,
      options.importedAt ?? daysAgo(1),
    ),
  );
  ticket.markReactionAsDisplayed('PENDING');
  return ticket;
}

async function setup(
  tickets: Ticket[],
  pennylaneOptions: Parameters<typeof fakePennylane>[0] = {},
) {
  const stored = inMemoryTickets();
  for (const ticket of tickets) {
    await stored.repository.add(
      ticket,
      new TicketFile('application/pdf', null, Buffer.from('pdf')),
    );
  }
  const discord = new RecordingStrategy();
  const notifier = new TicketNotifierService(
    new MessagingGateway([discord]),
    fakeUsers([alice]),
  );
  const reactions = new TicketReactionService(stored.repository, notifier);
  const pennylaneFake = fakePennylane(pennylaneOptions);
  const service = new MatchTicketsService(
    stored.repository,
    pennylaneFake.invoices,
    pennylaneFake.transactions,
    notifier,
    reactions,
  );
  return {
    match: () => service.matchCompany('c1'),
    status: (id: string) => stored.stored(id)!.status,
    stored,
    pennylaneFake,
    discord,
  };
}

describe('MatchTicketsService', () => {
  // the 10 days before MANUAL count from now: a fixed now (only Date is
  // faked, timers run as usual)
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('already matched in Pennylane', () => {
    it('records it MATCHED, without matching again', async () => {
      const { match, stored, pennylaneFake, discord } = await setup(
        [pendingTicket('t1')],
        { reconciledElsewhere: [20], transactions: [debit()] },
      );

      await match();

      expect(stored.stored('t1')!.state).toMatchObject({
        status: 'MATCHED',
      });
      expect(pennylaneFake.matches).toEqual([]);
      expect(pennylaneFake.listedRanges).toEqual([]);
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['✅']);
    });
  });

  describe('out of scope', () => {
    it('goes MANUAL when the invoice is no longer in Pennylane, and tells why', async () => {
      const { match, stored, discord } = await setup([pendingTicket('t1')], {
        deletedInvoices: [20],
      });

      await match();

      expect(stored.stored('t1')!.state).toMatchObject({
        status: 'MANUAL',
        issue: 'invoice_not_in_pennylane',
      });
      // a reply to the user's message: why, and not to send it again
      expect(discord.sent).toEqual([
        expect.objectContaining({
          replyToMessageId: 'm-t1',
          text: expect.stringContaining('no longer in Pennylane'),
        }),
      ]);
      expect(discord.sent[0].text).toContain('no need to send it again');
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['⚠️']);
    });

    it('goes MANUAL 10 days after the import of a receipt paid at once, not before', async () => {
      const { match, status, stored } = await setup([
        pendingTicket('recent', { importedAt: daysAgo(9) }),
        pendingTicket('old', { invoiceId: 21, importedAt: daysAgo(10) }),
      ]);

      await match();

      expect(status('recent')).toBe('PENDING_MATCH');
      expect(stored.stored('old')!.state).toMatchObject({
        status: 'MANUAL',
        issue: 'no_match_in_time',
      });
    });

    it('waits until 10 days after the due date of an invoice paid later', async () => {
      const { match, status } = await setup([
        pendingTicket('t1', {
          issuedOn: '2026-11-01',
          dueOn: '2026-12-01',
          importedAt: daysAgo(25),
        }),
      ]);

      await match();

      expect(status('t1')).toBe('PENDING_MATCH');
    });

    it('waits 10 days after the import of a receipt sent weeks after its payment', async () => {
      const { match, status } = await setup([
        pendingTicket('t1', { issuedOn: '2026-10-01', importedAt: daysAgo(9) }),
      ]);

      await match();

      expect(status('t1')).toBe('PENDING_MATCH');
    });
  });

  describe('awaiting a match', () => {
    it('matches the single transaction of the same day and amount', async () => {
      const { match, stored, pennylaneFake, discord } = await setup(
        [pendingTicket('t1')],
        { transactions: [debit()] },
      );

      await match();

      expect(pennylaneFake.matches).toEqual([
        { invoiceId: 20, transactionId: 500 },
      ]);
      expect(stored.stored('t1')!.state).toMatchObject({
        status: 'MATCHED',
      });
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['✅']);
    });

    it.each([
      ['4 days before the issue date', { date: new Date('2026-11-16') }],
      ['11 days after the due date', { date: new Date('2026-12-01') }],
      ['another amount', { amountCents: -1201 }],
      ['a credit', { amountCents: 1200 }],
      ['another currency', { currency: 'USD' }],
      ['a transaction matched already', { outstandingCents: 0 }],
    ])('does not match %s', async (_case, overrides) => {
      const { match, status, pennylaneFake } = await setup(
        [pendingTicket('t1')],
        { transactions: [debit(overrides)] },
      );

      await match();

      expect(pennylaneFake.matches).toEqual([]);
      expect(status('t1')).toBe('PENDING_MATCH');
    });

    it('matches neither of two tickets fitting the same transaction', async () => {
      const { match, status, pennylaneFake } = await setup(
        [pendingTicket('t1'), pendingTicket('t2', { invoiceId: 21 })],
        { transactions: [debit()] },
      );

      await match();

      expect(pennylaneFake.matches).toEqual([]);
      expect(status('t1')).toBe('PENDING_MATCH');
      expect(status('t2')).toBe('PENDING_MATCH');
    });

    it('leaves the ticket for the next run when several transactions fit', async () => {
      const { match, status, pennylaneFake } = await setup(
        [pendingTicket('t1')],
        {
          transactions: [debit(), debit({ id: 501 })],
        },
      );

      await match();

      expect(pennylaneFake.matches).toEqual([]);
      expect(status('t1')).toBe('PENDING_MATCH');
    });

    it('matches an invoice paid later, its supplier named in the label', async () => {
      const { match, stored, pennylaneFake } = await setup(
        [pendingTicket('t1', { issuedOn: '2026-11-01', dueOn: '2026-12-01' })],
        { transactions: [debit({ date: new Date('2026-11-28') })] },
      );

      await match();

      expect(pennylaneFake.matches).toEqual([
        { invoiceId: 20, transactionId: 500 },
      ]);
      expect(stored.stored('t1')!.state).toMatchObject({ status: 'MATCHED' });
    });

    it('does not match on another day a label that does not name the supplier', async () => {
      const { match, status } = await setup([pendingTicket('t1')], {
        transactions: [
          debit({ date: new Date('2026-11-25'), label: 'CB RYANAIR' }),
        ],
      });

      await match();

      expect(status('t1')).toBe('PENDING_MATCH');
    });

    it('matches by date an invoice paid on its due date, its supplier not named', async () => {
      const { match, pennylaneFake } = await setup(
        [pendingTicket('t1', { issuedOn: '2026-11-01', dueOn: '2026-11-25' })],
        {
          transactions: [
            // the issue date: an invoice with terms is not paid then
            debit({ id: 501, date: new Date('2026-11-01'), label: 'CB 4021' }),
            debit({
              id: 502,
              date: new Date('2026-11-25'),
              label: 'PRLV SEPA 0029',
            }),
          ],
        },
      );

      await match();

      expect(pennylaneFake.matches).toEqual([
        { invoiceId: 20, transactionId: 502 },
      ]);
    });

    it('breaks a tie of the same day with the supplier named', async () => {
      const { match, pennylaneFake } = await setup([pendingTicket('t1')], {
        transactions: [
          debit({ id: 501, label: 'CB RYANAIR' }),
          debit({ id: 502, label: 'CB EASYJET' }),
        ],
      });

      await match();

      expect(pennylaneFake.matches).toEqual([
        { invoiceId: 20, transactionId: 502 },
      ]);
    });

    it('does not match by date a transaction another ticket could be paid with', async () => {
      const { match, status } = await setup(
        [
          pendingTicket('t1', { supplierName: 'Acme' }),
          pendingTicket('t2', {
            invoiceId: 21,
            supplierName: 'Ryanair',
            issuedOn: '2026-11-18',
          }),
        ],
        { transactions: [debit({ label: 'CB 4021' })] },
      );

      await match();

      expect(status('t1')).toBe('PENDING_MATCH');
      expect(status('t2')).toBe('PENDING_MATCH');
    });

    it('matches the ticket whose supplier is named, though another could be paid with it', async () => {
      const { match, status } = await setup(
        [
          pendingTicket('t1'),
          pendingTicket('t2', {
            invoiceId: 21,
            supplierName: 'Ryanair',
            issuedOn: '2026-11-18',
          }),
        ],
        { transactions: [debit({ date: new Date('2026-11-22') })] },
      );

      await match();

      expect(status('t1')).toBe('MATCHED');
      expect(status('t2')).toBe('PENDING_MATCH');
    });

    it('logs why the tickets wait', async () => {
      const log = vi.spyOn(Logger.prototype, 'log');
      const { match } = await setup(
        [
          pendingTicket('matched'),
          pendingTicket('alone', {
            invoiceId: 21,
            totalCents: 999,
          }),
          pendingTicket('tied', {
            invoiceId: 22,
            totalCents: 350,
          }),
        ],
        {
          transactions: [
            debit(),
            debit({ id: 501, amountCents: -350, outstandingCents: 350 }),
            debit({ id: 502, amountCents: -350, outstandingCents: 350 }),
          ],
        },
      );

      await match();

      expect(log).toHaveBeenCalledWith('Bank matching done', {
        event: 'ticket.match.summary',
        companyId: 'c1',
        matched: 1,
        noCandidate: 1,
        undecided: 1,
        contested: 0,
      });
      log.mockRestore();
    });

    it('lists the transactions once, over every window', async () => {
      const { match, status, pennylaneFake } = await setup(
        [
          pendingTicket('t1'),
          pendingTicket('t2', {
            invoiceId: 21,
            totalCents: 350,
            dueOn: '2026-12-20',
          }),
        ],
        {
          transactions: [
            debit(),
            debit({ id: 501, amountCents: -350, outstandingCents: 350 }),
          ],
        },
      );

      await match();

      expect(pennylaneFake.listedRanges).toEqual([
        { from: new Date('2026-11-17'), to: new Date('2026-12-30') },
      ]);
      // each ticket with its own transaction
      expect(pennylaneFake.matches).toEqual([
        { invoiceId: 20, transactionId: 500 },
        { invoiceId: 21, transactionId: 501 },
      ]);
      expect(status('t1')).toBe('MATCHED');
      expect(status('t2')).toBe('MATCHED');
    });
  });

  it('skips a company being matched already (the job and an import at once)', async () => {
    const { match, status, pennylaneFake } = await setup(
      [pendingTicket('t1')],
      {
        transactions: [debit()],
      },
    );

    await Promise.all([match(), match()]);

    expect(pennylaneFake.matches).toHaveLength(1);
    expect(status('t1')).toBe('MATCHED');

    // free again once done
    await expect(match()).resolves.toBeUndefined();
  });

  it('goes on with the next tickets when a reaction cannot be shown', async () => {
    const { match, status, stored, discord } = await setup(
      [
        pendingTicket('t1'),
        pendingTicket('t2', { invoiceId: 21, totalCents: 350 }),
      ],
      {
        transactions: [
          debit(),
          debit({ id: 501, amountCents: -350, outstandingCents: 350 }),
        ],
      },
    );
    discord.react = async () => {
      throw new Error('Discord down');
    };

    await match();

    expect(status('t1')).toBe('MATCHED');
    expect(status('t2')).toBe('MATCHED');
    // still outdated: shown again on the next sync
    expect(stored.stored('t1')!.isReactionOutdated).toBe(true);
  });

  it('keeps the tickets for the next run when Pennylane fails', async () => {
    const { match, status } = await setup([pendingTicket('t1')], {
      transactionsError: new PennylaneApiError('unavailable', {
        method: 'GET',
        path: '/transactions',
        status: 503,
      }),
    });

    await expect(match()).resolves.toBeUndefined();

    expect(status('t1')).toBe('PENDING_MATCH');
  });

  it('does nothing when the company is not connected', async () => {
    const { match, status, pennylaneFake } = await setup(
      [pendingTicket('t1')],
      {
        notConnected: true,
        transactions: [debit()],
      },
    );

    await match();

    expect(pennylaneFake.listedRanges).toEqual([]);
    expect(status('t1')).toBe('PENDING_MATCH');
  });
});
