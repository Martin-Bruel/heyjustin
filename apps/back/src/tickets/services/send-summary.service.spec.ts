import { Logger } from '../../logging/index.js';
import { MessagingGateway } from '../../messaging/index.js';
import type { User } from '../../users/index.js';
import { InvoiceDetails } from '../models/invoice-details.js';
import { PennylaneInfo } from '../models/pennylane-info.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import { TicketFile } from '../models/ticket-file.js';
import {
  RecordingStrategy,
  discordDown,
} from '../../../test/fakes/messaging.fake.js';
import { inMemoryTickets } from '../../../test/fakes/tickets.fake.js';
import { fakeUsers } from '../../../test/fakes/users.fake.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { SendSummaryService } from './send-summary.service.js';
import { TicketNotifierService } from './ticket-notifier.service.js';

const alice: User = {
  id: 'u1',
  companyId: 'c1',
  channel: 'DISCORD',
  externalId: 'discord-alice',
  language: 'en',
};
const bob: User = { ...alice, id: 'u2', externalId: 'discord-bob' };

const NOW = new Date('2026-12-03T12:00:00Z');
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

const command = new SourceMessage('DISCORD', 'summary-1');

function setup(lastSummaryAt = new Map<string, Date>()) {
  const tickets = inMemoryTickets();
  const discord = new RecordingStrategy();
  const users = fakeUsers([alice, bob], lastSummaryAt);
  const service = new SendSummaryService(
    tickets.repository,
    users,
    new TicketNotifierService(new MessagingGateway([discord]), users),
  );

  /** A ticket of `supplier`, matched `days` ago (its status changed then). */
  const matchedDaysAgo = async (
    days: number,
    supplier: string,
    userId = alice.id,
  ) => {
    vi.setSystemTime(daysAgo(days));
    const ticket = Ticket.create({
      id: supplier,
      companyId: 'c1',
      userId,
      source: new SourceMessage('DISCORD', `m-${supplier}`),
    });
    ticket.recordInvoiceDetails(
      new InvoiceDetails({
        supplier: {
          pennylaneId: 7,
          name: supplier,
          vatNumber: null,
          registrationNumber: null,
        },
        issuedOn: new Date('2026-10-01'),
        dueOn: new Date('2026-10-01'),
        totalCents: 1200,
        vatCents: 200,
        vatLines: [{ rateBasisPoints: 2000, netCents: 1000, vatCents: 200 }],
        currency: 'EUR',
      }),
    );
    ticket.startImport();
    ticket.recordPennylaneImport(new PennylaneInfo(7, 20, daysAgo(days)));
    ticket.matchTransaction();
    await tickets.repository.add(
      ticket,
      new TicketFile('application/pdf', null, Buffer.from('pdf')),
    );
    vi.setSystemTime(NOW);
  };

  return {
    summary: () => service.send(alice, command),
    matchedDaysAgo,
    discord,
    lastSummaryAt,
  };
}

describe('SendSummaryService', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('tells the changes of the last 30 days to a user never summarized, as a reply to the command', async () => {
    const { summary, matchedDaysAgo, discord, lastSummaryAt } = setup();
    await matchedDaysAgo(31, 'Too old');
    await matchedDaysAgo(10, 'easyJet');

    await summary();

    expect(discord.sent).toHaveLength(1);
    expect(discord.sent[0]).toMatchObject({
      recipientId: 'discord-alice',
      replyToMessageId: 'summary-1',
    });
    expect(discord.sent[0].text).toContain('📋 Since 03/11/2026');
    expect(discord.sent[0].text).toContain('• easyJet');
    expect(discord.sent[0].text).not.toContain('Too old');
    // the next one starts here
    expect(lastSummaryAt.get(alice.id)).toEqual(NOW);
  });

  it('then tells only what changed since the last summary', async () => {
    const { summary, matchedDaysAgo, discord } = setup(
      new Map([[alice.id, daysAgo(5)]]),
    );
    await matchedDaysAgo(10, 'Told already');
    await matchedDaysAgo(2, 'easyJet');

    await summary();

    expect(discord.sent[0].text).toContain('📋 Since 28/11/2026');
    expect(discord.sent[0].text).toContain('• easyJet');
    expect(discord.sent[0].text).not.toContain('Told already');
  });

  it('goes back 30 days at most, however old the last summary', async () => {
    const { summary, matchedDaysAgo, discord } = setup(
      new Map([[alice.id, daysAgo(90)]]),
    );
    await matchedDaysAgo(45, 'Too old');

    await summary();

    expect(discord.sent[0].text).toBe('📋 Since 03/11/2026: nothing new.');
  });

  it("tells only the user's own tickets", async () => {
    const { summary, matchedDaysAgo, discord } = setup();
    await matchedDaysAgo(2, "Bob's", bob.id);

    await summary();

    expect(discord.sent[0].text).not.toContain("Bob's");
  });

  it('keeps the period for the next summary when this one cannot be sent', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const { summary, discord, lastSummaryAt } = setup(
      new Map([[alice.id, daysAgo(5)]]),
    );
    discord.send = async () => {
      throw discordDown();
    };

    await expect(summary()).resolves.toBeUndefined();

    expect(lastSummaryAt.get(alice.id)).toEqual(daysAgo(5));
    expect(warn).toHaveBeenCalledWith(
      'Summary not sent',
      TICKET_LOG_EVENTS.summaryNotSent,
      expect.anything(),
    );
  });
});
