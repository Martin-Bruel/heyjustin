import { Logger } from '@nestjs/common';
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
import { RecordingStrategy } from '../../../test/fakes/messaging.fake.js';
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
  const reads: { document: unknown; companyId: string }[] = [];
  const reader = {
    read: async (document: unknown, companyId: string) => {
      reads.push({ document, companyId });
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
  vatRateBasisPoints: 2000,
  currency: 'EUR',
};

const rejected = new ReceiptReadingError(
  'Receipt rejected: the receipt is not readable',
  { cause: null },
);

const alice: User = {
  id: 'u1',
  companyId: 'c1',
  channel: 'DISCORD',
  externalId: 'discord-alice',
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

function setup(readerResult: Extraction | Error = extraction) {
  const { repository, ...tickets } = inMemoryTickets();
  const discord = new RecordingStrategy();
  const notifier = new TicketNotifierService(
    new MessagingGateway([discord]),
    fakeUsers([alice]),
  );
  const { reader, reads } = fakeReceiptReader(readerResult);
  const service = new ReceiveTicketService(
    repository,
    reader,
    notifier,
    new TicketReactionService(repository, notifier),
  );

  /** The stored status of the ticket each time a message is sent. */
  const storedStatusAtSend: (string | undefined)[] = [];
  const send = discord.send.bind(discord);
  discord.send = async (message) => {
    const [row] = tickets.rows.values();
    storedStatusAtSend.push(row?.status);
    return send(message);
  };

  return { service, repository, tickets, discord, reads, storedStatusAtSend };
}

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
    expect(reads).toEqual([{ document: file, companyId: 'c1' }]);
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
      // then the recap's id, to rewrite it with the outcome
      expect(tickets.stored(ticket!.id)!.recapMessageId).toBe('sent-1');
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
    it('saves FAILED, then replies with the issue, then shows ❌', async () => {
      const error = vi.spyOn(Logger.prototype, 'error');
      const { service, tickets, discord, storedStatusAtSend } = setup(rejected);

      const ticket = await service.receive(alice, document);

      expect(tickets.stored(ticket!.id)!.state).toEqual({
        status: 'FAILED',
        issue: rejected.message,
        invoiceDetails: null,
      });
      expect(storedStatusAtSend).toEqual(['FAILED']);
      // the issue as a reply: it also ends "is typing…" on Discord
      expect(discord.sent).toEqual([
        {
          recipientId: 'discord-alice',
          replyToMessageId: 'm1',
          text: '❌ I could not process this receipt: Receipt rejected: the receipt is not readable. Please send it again.',
        },
      ]);
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['❌']);
      // a known issue, not an incident
      expect(error).not.toHaveBeenCalled();
    });

    it('logs an unknown error as an incident, and never tells its text', async () => {
      const error = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});
      const incident = new Error('connect ECONNREFUSED 10.0.0.3');
      const { service, tickets, discord } = setup(incident);

      const ticket = await service.receive(alice, document);

      expect(error).toHaveBeenCalledWith('Extraction failed', incident, {
        event: TICKET_LOG_EVENTS.extractionFailed,
      });
      expect(tickets.stored(ticket!.id)!.state).toMatchObject({
        status: 'FAILED',
        issue: 'Could not read the receipt',
      });
      expect(discord.sent[0].text).not.toContain('ECONNREFUSED');
    });

    it('still shows ❌ when the failure reply cannot be sent', async () => {
      const { service, discord } = setup(rejected);
      discord.send = async () => {
        throw new Error('Discord down');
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
        if (message.buttons?.length) throw new Error('Discord down');
        return send(message);
      };

      const ticket = await service.receive(alice, document);

      expect(tickets.stored(ticket!.id)!.state).toMatchObject({
        status: 'FAILED',
        issue: 'Could not send the recap',
      });
      expect(discord.sent).toHaveLength(1);
      expect(discord.sent[0].text).toContain('Could not send the recap');
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['❌']);
    });
  });

  it('saves only the recap id after the recap: a click may have answered it already', async () => {
    const { service, tickets, discord } = setup();
    // a click on the recap, answered before the recap id is saved
    discord.send = async () => {
      const [row] = tickets.rows.values();
      row.status = 'CANCELLED';
      return 'recap-1';
    };

    const ticket = await service.receive(alice, document);

    const stored = tickets.rows.get(ticket!.id)!;
    expect(stored.status).toBe('CANCELLED');
    expect(stored.recapMessageId).toBe('recap-1');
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
      discord.processingError = new Error('Discord down');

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
