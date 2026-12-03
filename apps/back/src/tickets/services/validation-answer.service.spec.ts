import { Logger } from '@nestjs/common';
import { MessagingGateway } from '../../messaging/index.js';
import { PennylaneApiError } from '../../pennylane/index.js';
import {
  InvoiceDetails,
  type InvoiceSupplier,
} from '../models/invoice-details.js';
import type { User } from '../../users/index.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import { TicketFile } from '../models/ticket-file.js';
import { RecordingStrategy } from '../../../test/fakes/messaging.fake.js';
import { fakePennylane } from '../../../test/fakes/pennylane.fake.js';
import { inMemoryTickets } from '../../../test/fakes/tickets.fake.js';
import { fakeUsers } from '../../../test/fakes/users.fake.js';
import { ImportTicketService } from './import-ticket.service.js';
import { MatchTicketsService } from './match-tickets.service.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TicketReactionService } from './ticket-reaction.service.js';
import { ValidationAnswerService } from './validation-answer.service.js';

// --- Setup ---

const alice: User = {
  id: 'u1',
  companyId: 'c1',
  channel: 'DISCORD',
  externalId: 'discord-alice',
};
const bob: User = { ...alice, id: 'u2', externalId: 'discord-bob' };

const easyJet: InvoiceSupplier = {
  pennylaneId: 7,
  name: 'easyJet',
  vatNumber: 'GB745360068',
  registrationNumber: null,
};
const newSupplier: InvoiceSupplier = {
  name: 'Boulangerie Paul',
  vatNumber: 'FR40123456789',
  registrationNumber: '123456789',
  pennylaneId: null,
};

const invoiceDetailsWith = (
  supplier: InvoiceSupplier = easyJet,
  vatRateBasisPoints: number | null = 2000,
) =>
  new InvoiceDetails({
    supplier,
    issuedOn: new Date('2026-11-20'),
    dueOn: new Date('2026-11-20'),
    totalCents: 1200,
    vatCents: 200,
    vatRateBasisPoints,
    currency: 'EUR',
  });

const RECAP = 'recap-1';

async function setup(
  invoiceDetails = invoiceDetailsWith(),
  pennylaneOptions: Parameters<typeof fakePennylane>[0] = {},
) {
  const tickets = inMemoryTickets();
  const discord = new RecordingStrategy();
  const notifier = new TicketNotifierService(
    new MessagingGateway([discord]),
    fakeUsers([alice, bob]),
  );
  const reactions = new TicketReactionService(tickets.repository, notifier);
  const pennylaneFake = fakePennylane(pennylaneOptions);
  const importTicket = new ImportTicketService(
    tickets.repository,
    pennylaneFake.suppliers,
    pennylaneFake.invoices,
    reactions,
  );
  const service = new ValidationAnswerService(
    tickets.repository,
    importTicket,
    new MatchTicketsService(
      tickets.repository,
      pennylaneFake.invoices,
      pennylaneFake.transactions,
      notifier,
      reactions,
    ),
    notifier,
    reactions,
  );

  // a ticket whose recap was sent (no reaction yet)
  const ticket = Ticket.create({
    id: 't1',
    companyId: 'c1',
    userId: alice.id,
    source: new SourceMessage('DISCORD', 'm1'),
  });
  ticket.recordInvoiceDetails(invoiceDetails);
  ticket.recordRecapMessage(RECAP);
  await tickets.repository.add(
    ticket,
    new TicketFile('application/pdf', 'r.pdf', Buffer.from('pdf')),
  );

  return {
    service,
    importTicket,
    tickets,
    discord,
    pennylaneFake,
    stored: () => tickets.stored('t1')!,
  };
}

const unavailable = (path: string) =>
  new PennylaneApiError('unavailable', { method: 'POST', path, status: 503 });

// --- Tests ---

describe('ValidationAnswerService', () => {
  it('imports a validated receipt to its existing supplier', async () => {
    const { service, stored, pennylaneFake, discord } = await setup();

    await service.answer(alice, 'validate', 't1');

    expect(stored().state).toMatchObject({
      status: 'PENDING_MATCH',
      pennylaneInfo: { supplierId: 7, invoiceId: 20 },
    });
    expect(pennylaneFake.created).toEqual([]);
    expect(pennylaneFake.imports).toEqual([
      {
        fileAttachmentId: 10,
        supplierId: 7,
        issuedOn: new Date('2026-11-20'),
        dueOn: new Date('2026-11-20'),
        totalCents: 1200,
        vatCents: 200,
        currency: 'EUR',
        vatRate: 'FR_200',
        externalReference: 't1',
      },
    ]);
    // the recap loses its buttons at once, then shows the outcome
    expect(discord.edits.map((e) => e.messageId)).toEqual([RECAP, RECAP]);
    expect(discord.edits[0].text).toContain('⏳ Importing into Pennylane…');
    expect(discord.edits[1].text).toContain('📥 Imported into Pennylane.');
    expect(discord.edits[1].text).toContain('Supplier: easyJet');
    expect(discord.edits.every((e) => !e.buttons?.length)).toBe(true);
    // 🕓 once in Pennylane, until the bank transaction
    expect(discord.reactions.map((r) => r.emoji)).toEqual(['🕓']);
  });

  it('creates a new supplier with the identifiers read', async () => {
    const { service, stored, pennylaneFake } = await setup(
      invoiceDetailsWith(newSupplier),
    );

    await service.answer(alice, 'validate', 't1');

    expect(pennylaneFake.created).toEqual([
      {
        name: 'Boulangerie Paul',
        vatNumber: 'FR40123456789',
        regNo: '123456789',
      },
    ]);
    expect(pennylaneFake.imports[0].supplierId).toBe(99);
    expect(stored().state).toMatchObject({
      status: 'PENDING_MATCH',
      pennylaneInfo: { supplierId: 99 },
    });
  });

  it('fails before any write on a rate the reading should have refused (a bug)', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const { service, stored, pennylaneFake } = await setup(
      invoiceDetailsWith(easyJet, 1900),
    );

    await service.answer(alice, 'validate', 't1');

    expect(stored().state).toMatchObject({
      status: 'FAILED',
      issue: 'Could not import into Pennylane',
    });
    expect(pennylaneFake.created).toEqual([]);
    expect(pennylaneFake.uploads()).toBe(0);
    expect(pennylaneFake.imports).toEqual([]);
    // an incident, not a known failure
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('matches at once a payment already in the bank', async () => {
    const { service, stored, pennylaneFake, discord } = await setup(
      invoiceDetailsWith(),
      {
        transactions: [
          {
            id: 500,
            date: new Date('2026-11-20'),
            amountCents: -1200,
            currency: 'EUR',
            label: 'CB EASYJET',
            outstandingCents: 1200,
          },
        ],
      },
    );

    await service.answer(alice, 'validate', 't1');

    expect(stored().state).toMatchObject({
      status: 'MATCHED',
    });
    expect(pennylaneFake.matches).toEqual([
      { invoiceId: 20, transactionId: 500 },
    ]);
    expect(discord.reactions.map((r) => r.emoji)).toEqual(['🕓', '✅']);
  });

  it('cancels without importing', async () => {
    const { service, stored, pennylaneFake, discord } = await setup();

    await service.answer(alice, 'cancel', 't1');

    expect(stored().status).toBe('CANCELLED');
    expect(pennylaneFake.uploads()).toBe(0);
    expect(discord.edits).toHaveLength(1);
    expect(discord.edits[0].text).toContain('🚫 Cancelled.');
    expect(discord.reactions.map((r) => r.emoji)).toEqual(['🚫']);
  });

  it('imports once on a double click', async () => {
    const { service, pennylaneFake, stored } = await setup();

    await Promise.all([
      service.answer(alice, 'validate', 't1'),
      service.answer(alice, 'validate', 't1'),
    ]);

    expect(pennylaneFake.imports).toHaveLength(1);
    expect(stored().status).toBe('PENDING_MATCH');
  });

  it("ignores a click on another user's ticket, or an answered one", async () => {
    const { service, stored, pennylaneFake, discord } = await setup();

    await service.answer(bob, 'validate', 't1');
    await service.answer(alice, 'validate', 'unknown');
    expect(stored().status).toBe('AWAITING_VALIDATION');

    await service.answer(alice, 'cancel', 't1');
    await service.answer(alice, 'validate', 't1');

    expect(stored().status).toBe('CANCELLED');
    expect(pennylaneFake.uploads()).toBe(0);
    expect(discord.edits).toHaveLength(1);
  });

  it('fails the ticket when Pennylane is down, keeping the supplier created', async () => {
    const { service, stored, discord, pennylaneFake } = await setup(
      invoiceDetailsWith(newSupplier),
      { uploadError: unavailable('/file_attachments') },
    );

    await service.answer(alice, 'validate', 't1');

    expect(stored().state).toMatchObject({
      status: 'FAILED',
      issue: 'Pennylane unavailable',
    });
    expect(pennylaneFake.created).toHaveLength(1);
    expect(discord.edits.at(-1)?.text).toContain(
      '❌ Not imported: Pennylane unavailable. Please send the receipt again.',
    );
    expect(discord.reactions.map((r) => r.emoji)).toEqual(['❌']);
  });

  it('fails when Pennylane rejects the import (e.g. imported already)', async () => {
    const { service, stored } = await setup(invoiceDetailsWith(), {
      importError: new PennylaneApiError('rejected', {
        method: 'POST',
        path: '/supplier_invoices/import',
        status: 422,
      }),
    });

    await service.answer(alice, 'validate', 't1');

    expect(stored().state).toMatchObject({
      status: 'FAILED',
      issue: 'Pennylane rejected the request',
    });
  });
});
