import type { CompanyRepository } from '../../companies/index.js';
import type { CreateConnectionLinkService } from '../../onboarding/index.js';
import { Logger } from '../../logging/index.js';
import { MessagingGateway } from '../../messaging/index.js';
import {
  type Extraction,
  type ReceiptReaderService,
  ReceiptReadingError,
} from '../../receipts/index.js';
import type { User } from '../../users/index.js';
import { InvoiceDetails } from '../models/invoice-details.js';
import { SourceMessage } from '../models/source-message.js';
import { TicketFile } from '../models/ticket-file.js';
import { Ticket } from '../models/ticket.js';
import {
  RecordingStrategy,
  discordDown,
} from '../../../test/fakes/messaging.fake.js';
import { inMemoryTickets } from '../../../test/fakes/tickets.fake.js';
import { fakeUsers } from '../../../test/fakes/users.fake.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import {
  ReceiveTicketService,
  type IncomingDocument,
} from './receive-ticket.service.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TicketReactionService } from './ticket-reaction.service.js';

// --- Fakes: only the edges (database, AI, the messaging app itself) ---

/** The AI is an edge: faked by its result (its own spec uses a fake model). */
function fakeReceiptReader(result: Extraction | Error) {
  const reads: { document: unknown; companyId: string; note: string | null }[] =
    [];
  const reader = {
    read: async (document: unknown, companyId: string, note: string | null) => {
      reads.push({ document, companyId, note });
      if (result instanceof Error) throw result;
      return result;
    },
  } satisfies Record<keyof ReceiptReaderService, unknown>;
  return { reader: reader as unknown as ReceiptReaderService, reads };
}

// --- Setup ---

const extraction: Extraction = {
  supplier: {
    pennylaneId: null,
    name: 'Acme',
    vatNumber: null,
    registrationNumber: null,
  },
  issuedOn: new Date('2026-11-01'),
  dueOn: new Date('2026-11-01'),
  totalCents: 1200,
  vatCents: 200,
  vatLines: [{ rateBasisPoints: 2000, netCents: 1000, vatCents: 200 }],
  currency: 'EUR',
};

const rejected = new ReceiptReadingError('RECEIPT_UNREADABLE', {
  cause: null,
});

const alice: User = {
  id: 'u1',
  companyId: 'c1',
  channel: 'DISCORD',
  externalId: 'discord-alice',
  language: 'en',
};

const file = new TicketFile('image/jpeg', null, Buffer.from('fake'));

/** The incoming document, counting its downloads. */
function incomingDocument() {
  let downloads = 0;
  const document: IncomingDocument = {
    source: new SourceMessage('DISCORD', 'm1'),
    caption: 'lunch',
    downloadFile: async () => {
      downloads++;
      return file;
    },
  };
  return { document, downloads: () => downloads };
}
const { document } = incomingDocument();

/**
 * `isPennylaneConnected`: whether alice's company has its token;
 * `withConnectionLinks`: whether onboarding gives connection links (saas).
 */
function setup(
  readerResult: Extraction | Error = extraction,
  { isPennylaneConnected = true, withConnectionLinks = true } = {},
) {
  const { repository, ...tickets } = inMemoryTickets();
  const discord = new RecordingStrategy();
  const notifier = new TicketNotifierService(
    new MessagingGateway([discord]),
    fakeUsers([alice]),
  );
  const { reader, reads } = fakeReceiptReader(readerResult);
  const companies = {
    hasPennylaneToken: async () => isPennylaneConnected,
  } as unknown as CompanyRepository;
  /** the links given, with their company and expiry */
  const connectionLinks: { companyId: string; expiresAt: Date }[] = [];
  const createConnectionLinkService = {
    create: async (companyId: string, expiresAt: Date) => {
      connectionLinks.push({ companyId, expiresAt });
      return `https://heyjustin.test/connect#code-${connectionLinks.length}`;
    },
  } as unknown as CreateConnectionLinkService;
  const service = new ReceiveTicketService(
    repository,
    reader,
    notifier,
    new TicketReactionService(repository, notifier),
    companies,
    withConnectionLinks ? createConnectionLinkService : undefined,
  );

  /** The stored status of the ticket each time a message is sent. */
  const storedStatusAtSend: (string | undefined)[] = [];
  const send = discord.send.bind(discord);
  discord.send = async (message) => {
    const [row] = tickets.rows.values();
    storedStatusAtSend.push(row?.status);
    return send(message);
  };

  return {
    service,
    repository,
    tickets,
    discord,
    reads,
    storedStatusAtSend,
    connectionLinks,
  };
}

const HOUR_MS = 60 * 60 * 1000;

// --- Tests ---

describe('ReceiveTicketService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates the ticket and reads the received file for the sender's company", async () => {
    const { service, tickets, reads } = setup();

    const ticket = await service.receive(alice, document);

    expect(ticket).not.toBeNull();
    expect(ticket!.userId).toBe('u1');
    expect(ticket!.companyId).toBe('c1');
    expect(tickets.files.get(ticket!.id)).toBe(file);
    // the caption goes with it, as a hint
    expect(reads).toEqual([{ document: file, companyId: 'c1', note: 'lunch' }]);
  });

  it('ignores a message delivered twice, without downloading it again', async () => {
    const { service, tickets } = setup();
    const delivery = incomingDocument();

    await service.receive(alice, delivery.document);
    const second = await service.receive(alice, delivery.document);

    expect(second).toBeNull();
    expect(tickets.rows.size).toBe(1);
    expect(delivery.downloads()).toBe(1);
  });

  describe('after a reading', () => {
    it('saves AWAITING_VALIDATION, then sends the recap, without a reaction', async () => {
      const { service, tickets, discord, storedStatusAtSend } = setup();

      const ticket = await service.receive(alice, document);

      expect(tickets.stored(ticket!.id)!.state).toEqual({
        status: 'AWAITING_VALIDATION',
        invoiceDetails: new InvoiceDetails(extraction),
      });
      // saved before: a click on the recap must find the ticket awaiting it
      expect(storedStatusAtSend).toEqual(['AWAITING_VALIDATION']);
      expect(discord.sent).toHaveLength(1);
      expect(discord.sent[0]).toMatchObject({
        recipientId: 'discord-alice',
        replyToMessageId: 'm1',
      });
      expect(discord.sent[0].text).toContain('Acme');
      expect(discord.sent[0].buttons?.map((b) => b.id)).toEqual([
        `ticket:validate:${ticket!.id}`,
        `ticket:cancel:${ticket!.id}`,
      ]);
      // no reaction before the import
      expect(discord.reactions).toEqual([]);
    });
  });

  describe('after a failure', () => {
    it('saves FAILED, then replies with why, then shows ❌', async () => {
      const error = vi.spyOn(Logger.prototype, 'error');
      const { service, tickets, discord, storedStatusAtSend } = setup(rejected);

      const ticket = await service.receive(alice, document);

      expect(tickets.stored(ticket!.id)!.state).toEqual({
        status: 'FAILED',
        errorCode: 'RECEIPT_UNREADABLE',
        invoiceDetails: null,
      });
      expect(storedStatusAtSend).toEqual(['FAILED']);
      // why, as a reply: it also ends "is typing…" on Discord
      expect(discord.sent).toEqual([
        {
          recipientId: 'discord-alice',
          replyToMessageId: 'm1',
          text: '❌ I could not process this receipt: the receipt is not readable. Please send it again.',
        },
      ]);
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['❌']);
      // a known failure, not an incident
      expect(error).not.toHaveBeenCalled();
    });

    it('logs an unknown error as an incident, and never tells its text', async () => {
      const error = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});
      const incident = new Error('connect ECONNREFUSED 10.0.0.3');
      const { service, tickets, discord } = setup(incident);

      const ticket = await service.receive(alice, document);

      expect(error).toHaveBeenCalledWith(
        'Extraction failed',
        TICKET_LOG_EVENTS.extractionFailed,
        { error: incident },
      );
      expect(tickets.stored(ticket!.id)!.state).toMatchObject({
        status: 'FAILED',
        errorCode: 'TICKET_READING_UNEXPECTED',
      });
      expect(discord.sent[0].text).not.toContain('ECONNREFUSED');
    });

    it('still shows ❌ when the failure reply cannot be sent', async () => {
      const { service, discord } = setup(rejected);
      discord.send = async () => {
        throw discordDown();
      };

      const ticket = await service.receive(alice, document);

      expect(ticket!.status).toBe('FAILED');
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['❌']);
    });
  });

  describe('when the recap cannot be sent', () => {
    it('saves FAILED, since the ticket could never be answered, and says so', async () => {
      const { service, tickets, discord } = setup();
      const send = discord.send.bind(discord);
      discord.send = async (message) => {
        // the recap fails, the failure reply goes through
        if (message.buttons?.length) throw discordDown();
        return send(message);
      };

      const ticket = await service.receive(alice, document);

      expect(tickets.stored(ticket!.id)!.state).toMatchObject({
        status: 'FAILED',
        errorCode: 'TICKET_RECAP_NOT_SENT',
      });
      expect(discord.sent).toHaveLength(1);
      expect(discord.sent[0].text).toContain('Could not send the recap');
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['❌']);
    });
  });

  it('saves nothing after the recap: a click may have answered it already', async () => {
    const { service, tickets, discord } = setup();
    // a click on the recap, answered as soon as it is sent
    discord.send = async () => {
      const [row] = tickets.rows.values();
      row.status = 'CANCELLED';
      return 'recap-1';
    };

    const ticket = await service.receive(alice, document);

    expect(tickets.rows.get(ticket!.id)!.status).toBe('CANCELLED');
  });

  describe('before the company connects Pennylane', () => {
    const notConnected = { isPennylaneConnected: false };

    it('saves AWAITING_CONNECTION, then sends a preview with the link, valid 23 hours', async () => {
      const { service, tickets, discord, storedStatusAtSend, connectionLinks } =
        setup(extraction, notConnected);

      const ticket = await service.receive(alice, document);

      expect(tickets.stored(ticket!.id)!.state).toEqual({
        status: 'AWAITING_CONNECTION',
        invoiceDetails: new InvoiceDetails(extraction),
      });
      expect(storedStatusAtSend).toEqual(['AWAITING_CONNECTION']);
      expect(connectionLinks).toEqual([
        {
          companyId: 'c1',
          expiresAt: new Date(ticket!.createdAt.getTime() + 23 * HOUR_MS),
        },
      ]);
      // what was read and the link, no buttons: nothing to validate yet
      expect(discord.sent).toHaveLength(1);
      expect(discord.sent[0]).toMatchObject({
        recipientId: 'discord-alice',
        replyToMessageId: 'm1',
      });
      expect(discord.sent[0].buttons).toBeUndefined();
      expect(discord.sent[0].text).toContain('Supplier: Acme\n');
      expect(discord.sent[0].text).toContain(
        'https://heyjustin.test/connect#code-1',
      );
      expect(discord.reactions).toEqual([]);
    });

    it('ignores another receipt while one waits, sending nothing', async () => {
      const { service, tickets, discord, reads, connectionLinks } = setup(
        extraction,
        notConnected,
      );
      await service.receive(alice, document);
      const second = incomingDocument();

      const ticket = await service.receive(alice, {
        ...second.document,
        source: new SourceMessage('DISCORD', 'm2'),
      });

      expect(ticket).toBeNull();
      expect(second.downloads()).toBe(0);
      expect(reads).toHaveLength(1);
      expect(tickets.rows.size).toBe(1);
      // the preview of the first one only
      expect(discord.sent).toHaveLength(1);
      expect(connectionLinks).toHaveLength(1);
    });

    it('ignores another receipt while the first one is still being read', async () => {
      const { service, repository, tickets, discord, reads } = setup(
        extraction,
        notConnected,
      );
      // received a moment ago, its reading not over
      const beingRead = Ticket.create({
        id: 't-read',
        companyId: alice.companyId,
        userId: alice.id,
        source: new SourceMessage('DISCORD', 'm0'),
        beforeConnection: true,
      });
      await repository.add(
        beingRead,
        await incomingDocument().document.downloadFile(),
      );

      const ticket = await service.receive(alice, document);

      expect(ticket).toBeNull();
      expect(reads).toEqual([]);
      expect(tickets.rows.size).toBe(1);
      expect(discord.sent).toEqual([]);
    });

    it('keeps one receipt of several sent at the same time, sending nothing for the others', async () => {
      const { service, tickets, discord, reads } = setup(
        extraction,
        notConnected,
      );
      const others = [incomingDocument(), incomingDocument()];

      const received = await Promise.all([
        service.receive(alice, document),
        ...others.map((other, index) =>
          service.receive(alice, {
            ...other.document,
            source: new SourceMessage('DISCORD', `m${index + 2}`),
          }),
        ),
      ]);

      // all past the first check: the database keeps one
      expect(others.map((other) => other.downloads())).toEqual([1, 1]);
      expect(received.filter((ticket) => ticket !== null)).toHaveLength(1);
      expect(tickets.rows.size).toBe(1);
      expect(reads).toHaveLength(1);
      expect(discord.sent).toHaveLength(1);
    });

    it('replaces the waiting receipt once its link expired', async () => {
      const { service, tickets, discord } = setup(extraction, notConnected);
      const first = await service.receive(alice, document);
      // sent 24 hours ago
      tickets.rows.get(first!.id)!.createdAt = new Date(
        Date.now() - 24 * HOUR_MS,
      );

      const second = await service.receive(alice, {
        ...incomingDocument().document,
        source: new SourceMessage('DISCORD', 'm2'),
      });

      expect(tickets.stored(first!.id)!.state).toMatchObject({
        status: 'FAILED',
        errorCode: 'TICKET_CONNECTION_EXPIRED',
      });
      expect(discord.reactions).toEqual([
        { recipientId: 'discord-alice', messageId: 'm1', emoji: '❌' },
      ]);
      expect(tickets.stored(second!.id)!.status).toBe('AWAITING_CONNECTION');
    });

    it('fails a receipt whose preview cannot be sent', async () => {
      const { service, tickets, discord } = setup(extraction, notConnected);
      const send = discord.send.bind(discord);
      discord.send = async (message) => {
        // the preview fails, the failure reply goes through
        if (message.text.includes('connect')) throw discordDown();
        return send(message);
      };

      const ticket = await service.receive(alice, document);

      expect(tickets.stored(ticket!.id)!.state).toMatchObject({
        status: 'FAILED',
        errorCode: 'TICKET_RECAP_NOT_SENT',
      });
    });

    it('fails it unread without a page to connect from (self-hosted)', async () => {
      const { service, tickets, discord, reads } = setup(extraction, {
        ...notConnected,
        withConnectionLinks: false,
      });

      const ticket = await service.receive(alice, document);

      expect(reads).toEqual([]);
      expect(tickets.stored(ticket!.id)!.state).toEqual({
        status: 'FAILED',
        errorCode: 'PENNYLANE_NOT_CONNECTED',
        invoiceDetails: null,
      });
      expect(discord.sent[0].text).toContain('Pennylane is not connected');
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['❌']);
    });
  });

  describe('once the company connected Pennylane', () => {
    it('reads the waiting receipt again, then asks for its validation', async () => {
      const { service, tickets, discord, reads } = setup(extraction, {
        isPennylaneConnected: false,
      });
      const ticket = await service.receive(alice, document);

      await service.readAgainAfterConnection('c1');

      expect(reads).toHaveLength(2);
      expect(tickets.stored(ticket!.id)!.status).toBe('AWAITING_VALIDATION');
      // the preview, then the recap with its buttons
      expect(discord.sent).toHaveLength(2);
      expect(discord.sent[1].buttons?.map((b) => b.id)).toEqual([
        `ticket:validate:${ticket!.id}`,
        `ticket:cancel:${ticket!.id}`,
      ]);
    });

    it('reads it again once only', async () => {
      const { service, reads } = setup(extraction, {
        isPennylaneConnected: false,
      });
      await service.receive(alice, document);

      await service.readAgainAfterConnection('c1');
      await service.readAgainAfterConnection('c1');

      expect(reads).toHaveLength(2);
    });
  });

  describe('the processing indicator', () => {
    it('is shown on the message, and stopped before telling the outcome', async () => {
      const { service, discord } = setup(rejected);
      const stoppedWhen: boolean[] = [];
      const send = discord.send.bind(discord);
      discord.send = async (message) => {
        stoppedWhen.push(discord.processing[0].stopped());
        return send(message);
      };
      const react = discord.react.bind(discord);
      discord.react = async (update) => {
        stoppedWhen.push(discord.processing[0].stopped());
        await react(update);
      };

      await service.receive(alice, document);

      expect(discord.processing.map((p) => p.messageId)).toEqual(['m1']);
      expect(stoppedWhen).toEqual([true, true]);
    });

    it('lets the flow go on when it cannot be shown', async () => {
      const { service, discord } = setup();
      discord.processingError = discordDown();

      const ticket = await service.receive(alice, document);

      expect(ticket!.status).toBe('AWAITING_VALIDATION');
      expect(discord.sent).toHaveLength(1);
    });
  });

  it('tells the user nothing when the ticket cannot be saved after the reading', async () => {
    const { service, repository, discord } = setup();
    repository.save = async () => {
      throw new Error('database down');
    };

    await expect(service.receive(alice, document)).rejects.toThrow(
      'database down',
    );

    expect(discord.sent).toEqual([]);
    expect(discord.reactions).toEqual([]);
    // the finally ran: "is typing…" stopped all the same
    expect(discord.processing[0].stopped()).toBe(true);
  });
});
