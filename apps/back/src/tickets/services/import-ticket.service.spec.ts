import { Logger } from '../../logging/index.js';
import { MessagingGateway } from '../../messaging/index.js';
import {
  PennylaneRejectedError,
  PennylaneUnavailableError,
} from '../../pennylane/index.js';
import type { User } from '../../users/index.js';
import { TicketFileNotFoundError } from '../errors/ticket-file-not-found.error.js';
import { UnexpectedTicketStatusError } from '../errors/unexpected-ticket-status.error.js';
import { UnsupportedPennylaneVatRateError } from '../errors/unsupported-pennylane-vat-rate.error.js';
import {
  InvoiceDetails,
  type InvoiceSupplier,
} from '../models/invoice-details.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import { TicketFile } from '../models/ticket-file.js';
import { RecordingStrategy } from '../../../test/fakes/messaging.fake.js';
import { fakePennylane } from '../../../test/fakes/pennylane.fake.js';
import { inMemoryTickets } from '../../../test/fakes/tickets.fake.js';
import { fakeUsers } from '../../../test/fakes/users.fake.js';
import { ImportTicketService } from './import-ticket.service.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TicketReactionService } from './ticket-reaction.service.js';

// --- Setup ---

const alice: User = {
  id: 'u1',
  companyId: 'c1',
  channel: 'DISCORD',
  externalId: 'discord-alice',
  language: 'en',
};

const easyJet: InvoiceSupplier = {
  pennylaneId: 7,
  name: 'easyJet',
  vatNumber: 'GB745360068',
  registrationNumber: null,
};
const newSupplier: InvoiceSupplier = {
  pennylaneId: null,
  name: 'Boulangerie Paul',
  vatNumber: 'FR40123456789',
  registrationNumber: '123456789',
};

const invoiceDetailsWith = (
  supplier: InvoiceSupplier = easyJet,
  vatRateBasisPoints = 2000,
) =>
  new InvoiceDetails({
    supplier,
    issuedOn: new Date('2026-11-20'),
    dueOn: new Date('2026-11-20'),
    totalCents: 1200,
    vatCents: 200,
    vatLines: [
      { rateBasisPoints: vatRateBasisPoints, netCents: 1000, vatCents: 200 },
    ],
    currency: 'EUR',
  });

const file = new TicketFile('application/pdf', 'r.pdf', Buffer.from('pdf'));

/** An IMPORTING ticket, stored with its file unless `withoutFile`. */
async function setup(
  invoiceDetails = invoiceDetailsWith(),
  options: Parameters<typeof fakePennylane>[0] & { withoutFile?: boolean } = {},
) {
  const tickets = inMemoryTickets();
  const discord = new RecordingStrategy();
  const notifier = new TicketNotifierService(
    new MessagingGateway([discord]),
    fakeUsers([alice]),
  );
  const pennylane = fakePennylane(options);
  const service = new ImportTicketService(
    tickets.repository,
    pennylane.suppliers,
    pennylane.invoices,
    new TicketReactionService(tickets.repository, notifier),
  );

  const ticket = Ticket.create({
    id: 't1',
    companyId: 'c1',
    userId: alice.id,
    source: new SourceMessage('DISCORD', 'm1'),
  });
  ticket.recordInvoiceDetails(invoiceDetails);
  ticket.startImport();
  await tickets.repository.add(ticket, file);
  if (options.withoutFile) tickets.files.delete(ticket.id);

  return {
    service,
    ticket,
    pennylane,
    discord,
    stored: () => tickets.stored('t1')!,
  };
}

// --- Tests ---

describe('ImportTicketService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('when every Pennylane call succeeds', () => {
    it('imports the invoice of a known supplier, then saves PENDING_MATCH and shows 📥', async () => {
      const { service, ticket, pennylane, discord, stored } = await setup();

      await service.import(ticket);

      expect(pennylane.created).toEqual([]);
      expect(pennylane.uploads()).toBe(1);
      expect(pennylane.imports).toEqual([
        {
          fileAttachmentId: 10,
          supplierId: 7,
          issuedOn: new Date('2026-11-20'),
          dueOn: new Date('2026-11-20'),
          totalCents: 1200,
          vatCents: 200,
          currency: 'EUR',
          lines: [{ vatRate: 'FR_200', totalCents: 1200, vatCents: 200 }],
          externalReference: 't1',
        },
      ]);
      expect(stored().state).toMatchObject({
        status: 'PENDING_MATCH',
        pennylaneInfo: { supplierId: 7, invoiceId: 20 },
      });
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['📥']);
    });

    it('imports one invoice line per VAT rate', async () => {
      const { service, ticket, pennylane } = await setup(
        new InvoiceDetails({
          supplier: easyJet,
          issuedOn: new Date('2026-11-20'),
          dueOn: new Date('2026-11-20'),
          totalCents: 8960,
          vatCents: 951,
          vatLines: [
            { rateBasisPoints: 1000, netCents: 6508, vatCents: 651 },
            { rateBasisPoints: 2000, netCents: 1501, vatCents: 300 },
          ],
          currency: 'EUR',
        }),
      );

      await service.import(ticket);

      expect(pennylane.imports[0]).toMatchObject({
        totalCents: 8960,
        vatCents: 951,
        lines: [
          { vatRate: 'FR_100', totalCents: 7159, vatCents: 651 },
          { vatRate: 'FR_200', totalCents: 1801, vatCents: 300 },
        ],
      });
    });

    it('creates a new supplier first, with the identifiers read', async () => {
      const { service, ticket, pennylane, stored } = await setup(
        invoiceDetailsWith(newSupplier),
      );

      await service.import(ticket);

      expect(pennylane.created).toEqual([
        {
          name: 'Boulangerie Paul',
          vatNumber: 'FR40123456789',
          regNo: '123456789',
        },
      ]);
      expect(pennylane.imports[0].supplierId).toBe(99);
      expect(stored().state).toMatchObject({
        status: 'PENDING_MATCH',
        pennylaneInfo: { supplierId: 99 },
      });
    });
  });

  describe('when Pennylane fails', () => {
    it("saves FAILED with Pennylane's code, stops there and shows ❌", async () => {
      const warn = vi.spyOn(Logger.prototype, 'warn');
      const uploadError = new PennylaneUnavailableError();
      const { service, ticket, pennylane, discord, stored } = await setup(
        invoiceDetailsWith(),
        { uploadError },
      );

      await service.import(ticket);

      expect(pennylane.imports).toEqual([]);
      expect(stored().state).toMatchObject({
        status: 'FAILED',
        errorCode: 'PENNYLANE_UNAVAILABLE',
      });
      expect(discord.reactions.map((r) => r.emoji)).toEqual(['❌']);
      // an expected outcome, not an incident
      expect(warn).toHaveBeenCalledWith(
        'Pennylane import failed',
        'ticket.import.failed',
        expect.objectContaining({ error: uploadError }),
      );
    });

    it('fails when Pennylane refuses the invoice (e.g. imported already)', async () => {
      const importError = new PennylaneRejectedError();
      const { service, ticket, stored } = await setup(invoiceDetailsWith(), {
        importError,
      });

      await service.import(ticket);

      expect(stored().state).toMatchObject({
        status: 'FAILED',
        errorCode: 'PENNYLANE_REJECTED',
      });
    });
  });

  describe('on a bug', () => {
    it.each([
      [
        'a VAT rate with no Pennylane code',
        () => setup(invoiceDetailsWith(easyJet, 1900)),
        UnsupportedPennylaneVatRateError,
      ],
      [
        'a missing file',
        () => setup(invoiceDetailsWith(), { withoutFile: true }),
        TicketFileNotFoundError,
      ],
    ])(
      'fails on %s before any write, logged as an incident',
      async (_case, setupBug, errorClass) => {
        const error = vi
          .spyOn(Logger.prototype, 'error')
          .mockImplementation(() => {});
        const { service, ticket, pennylane, stored } = await setupBug();

        await service.import(ticket);

        expect(pennylane.created).toEqual([]);
        expect(pennylane.uploads()).toBe(0);
        expect(pennylane.imports).toEqual([]);
        expect(stored().state).toMatchObject({
          status: 'FAILED',
          errorCode: 'TICKET_IMPORT_UNEXPECTED',
        });
        expect(error).toHaveBeenCalledWith(
          'Pennylane import failed',
          'ticket.import.failed',
          expect.objectContaining({ error: expect.any(errorClass) }),
        );
      },
    );

    it('refuses a ticket that is not IMPORTING', async () => {
      const { service } = await setup();
      const receivedTicket = Ticket.create({
        id: 't2',
        companyId: 'c1',
        userId: alice.id,
        source: new SourceMessage('DISCORD', 'm2'),
      });

      await expect(service.import(receivedTicket)).rejects.toThrow(
        UnexpectedTicketStatusError,
      );
    });
  });
});
