import { discordDown } from '../../../test/fakes/messaging.fake.js';
import { Logger } from '../../logging/index.js';
import { SourceMessage } from '../models/source-message.js';
import type { MessagingGateway } from '../../messaging/index.js';
import type { User, UserRepository } from '../../users/index.js';
import {
  TicketUserMovedError,
  TicketUserNotFoundError,
} from '../errors/ticket-recipient-unavailable.error.js';
import { InvoiceDetails } from '../models/invoice-details.js';
import { Ticket } from '../models/ticket.js';
import { TicketNotifierService } from './ticket-notifier.service.js';

const ticket = Ticket.create({
  id: 't1',
  companyId: 'c1',
  userId: 'u1',
  source: new SourceMessage('DISCORD', 'm1'),
});

function notifierFor(user: User | null) {
  const reactions: unknown[] = [];
  const messaging = {
    react: async (update: unknown) => {
      reactions.push(update);
    },
  } as unknown as MessagingGateway;
  const users = { findById: async () => user } as unknown as UserRepository;
  return { notifier: new TicketNotifierService(messaging, users), reactions };
}

describe('TicketNotifierService', () => {
  it("reacts on the original message, addressed to the user's identity", async () => {
    const { notifier, reactions } = notifierFor({
      id: 'u1',
      companyId: 'c1',
      channel: 'DISCORD',
      externalId: 'discord-alice',
      language: 'en',
    });

    await notifier.showReaction(ticket, 'IMPORTED');

    expect(reactions).toEqual([
      {
        channel: 'DISCORD',
        recipientId: 'discord-alice',
        messageId: 'm1',
        emoji: '📥',
      },
    ]);
  });

  it('refuses when the user moved to another channel', async () => {
    const { notifier, reactions } = notifierFor({
      id: 'u1',
      companyId: 'c1',
      channel: 'WHATSAPP',
      externalId: '33612345678',
      language: 'en',
    });

    await expect(notifier.showReaction(ticket, 'IMPORTED')).rejects.toThrow(
      TicketUserMovedError,
    );
    expect(reactions).toEqual([]);
  });

  it('refuses when the user no longer exists', async () => {
    const { notifier } = notifierFor(null);

    await expect(notifier.showReaction(ticket, 'IMPORTED')).rejects.toThrow(
      TicketUserNotFoundError,
    );
  });

  it('never throws for a reply to a rejected message: nothing was created', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const failingMessaging = {
      send: async () => {
        throw discordDown();
      },
    } as unknown as MessagingGateway;
    const notifier = new TicketNotifierService(
      failingMessaging,
      {} as UserRepository,
    );
    const alice: User = {
      id: 'u1',
      companyId: 'c1',
      channel: 'DISCORD',
      externalId: 'discord-alice',
      language: 'en',
    };
    const source = new SourceMessage('DISCORD', 'm1');

    await expect(notifier.askSupportedFile(source, alice)).resolves.toBe(
      undefined,
    );
    await expect(
      notifier.askOneReceiptPerMessage(source, alice, 2),
    ).resolves.toBe(undefined);
    // a known failure of the app: a warning that says what failed
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      'Reply not sent',
      'ticket.reply.not_sent',
      {
        error: expect.objectContaining({ name: 'MessagingUnavailableError' }),
      },
    );
    warn.mockRestore();
  });

  it('logs an unknown error as an incident, still without throwing', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const bug = new TypeError('Cannot read properties of undefined');
    const notifier = new TicketNotifierService(
      {
        send: async () => {
          throw bug;
        },
      } as unknown as MessagingGateway,
      {} as UserRepository,
    );

    await notifier.askSupportedFile(new SourceMessage('DISCORD', 'm1'), {
      id: 'u1',
      companyId: 'c1',
      channel: 'DISCORD',
      externalId: 'discord-alice',
      language: 'en',
    });

    expect(error).toHaveBeenCalledWith(
      'Reply not sent',
      'ticket.reply.not_sent',
      {
        error: bug,
      },
    );
    error.mockRestore();
  });

  it("writes to the user in their language, the recap's buttons included", async () => {
    const sent: { text: string; buttons?: { label: string }[] }[] = [];
    const messaging = {
      send: async (message: (typeof sent)[number]) => {
        sent.push(message);
        return 'recap-1';
      },
    } as unknown as MessagingGateway;
    const camille: User = {
      id: 'u1',
      companyId: 'c1',
      channel: 'DISCORD',
      externalId: 'discord-camille',
      language: 'fr',
    };
    const notifier = new TicketNotifierService(messaging, {
      findById: async () => camille,
    } as unknown as UserRepository);

    await notifier.requestValidation(
      ticket,
      new InvoiceDetails({
        supplier: {
          name: 'easyJet',
          vatNumber: null,
          registrationNumber: null,
          pennylaneId: 1,
        },
        issuedOn: new Date('2026-11-01'),
        dueOn: new Date('2026-11-01'),
        totalCents: 1200,
        vatCents: 200,
        vatLines: [{ rateBasisPoints: 2000, netCents: 1000, vatCents: 200 }],
        currency: 'EUR',
      }),
    );

    expect(sent[0].text).toMatch(/^🧾 Nouveau justificatif\n/);
    expect(sent[0].buttons?.map((button) => button.label)).toEqual([
      'Valider',
      'Annuler',
    ]);
  });
});
