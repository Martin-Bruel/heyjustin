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
import {
  fakePennylane,
  fakeUsers,
  inMemoryTickets,
  RecordingStrategy,
} from '../testing/ticket-fakes.js';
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
  date: '2026-11-20',
  amountCents: -1200,
  currency: 'EUR',
  label: 'CB EASYJET',
  outstandingCents: 1200,
  ...overrides,
});

/** An imported ticket, 🕓 shown, its invoice `invoiceId` in Pennylane. */
function pendingTicket(
  id: string,
  options: { invoiceId?: number; importedAt?: Date; totalCents?: number } = {},
): Ticket {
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
        name: 'easyJet',
        vatNumber: null,
        registrationNumber: null,
      },
      issuedOn: new Date('2026-11-20'),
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
      expect(pennylaneFake.listedDays).toEqual([]);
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

    it('goes MANUAL 10 days after the import, not before', async () => {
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
      ['another day', { date: '2026-11-21' }],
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

    it('lists the transactions once per day', async () => {
      const { match, status, pennylaneFake } = await setup(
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

      await match();

      expect(pennylaneFake.listedDays).toEqual(['2026-11-20']);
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

    expect(pennylaneFake.listedDays).toEqual([]);
    expect(status('t1')).toBe('PENDING_MATCH');
  });
});
