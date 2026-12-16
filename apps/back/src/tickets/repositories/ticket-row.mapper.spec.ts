import { SourceMessage } from '../models/source-message.js';
import { Prisma, type Ticket as TicketRow } from '../../prisma/index.js';
import { InvoiceDetails } from '../models/invoice-details.js';
import { PennylaneInfo } from '../models/pennylane-info.js';
import { Ticket } from '../models/ticket.js';
import { InconsistentTicketRowError } from './inconsistent-ticket-row.error.js';
import { toTicket, toTicketRow } from './ticket-row.mapper.js';

const invoiceDetails = new InvoiceDetails({
  supplier: {
    pennylaneId: 42,
    name: 'Acme SAS',
    vatNumber: 'FR40123456789',
    registrationNumber: '123456789',
  },
  issuedOn: new Date('2026-11-01'),
  dueOn: new Date('2026-12-01'),
  totalCents: 1200,
  vatCents: 200,
  vatLines: [{ rateBasisPoints: 2000, netCents: 1000, vatCents: 200 }],
  currency: 'EUR',
});
const pennylaneInfo = new PennylaneInfo(1, 2, new Date('2026-11-21T10:00:00Z'));

const newTicket = () =>
  Ticket.create({
    id: 't1',
    companyId: 'c1',
    userId: 'u1',
    source: new SourceMessage('WHATSAPP', 'wamid.1'),
    caption: 'lunch',
  });

/** What Prisma would return for a saved ticket. */
const asRow = (ticket: Ticket): TicketRow => {
  const row = toTicketRow(ticket);
  return {
    ...row,
    // Prisma.DbNull is read back as null
    vatLines:
      row.vatLines === Prisma.DbNull
        ? null
        : (row.vatLines as TicketRow['vatLines']),
    updatedAt: new Date(),
    statusChangedAt: new Date(),
  };
};

describe('ticket row mapper', () => {
  it('round-trips a RECEIVED ticket with empty columns', () => {
    const ticket = newTicket();
    const row = asRow(ticket);

    expect(row.totalCents).toBeNull();
    expect(row.pennylaneInvoiceId).toBeNull();
    // SQL NULL in the JSON column, not the JSON value null
    expect(toTicketRow(ticket).vatLines).toBe(Prisma.DbNull);
    expect(toTicket(row).state).toEqual({
      status: 'RECEIVED',
      beforeConnection: false,
    });
    expect(row.connectionWaitUserId).toBeNull();
  });

  it("stores the user's waiting place while read before the connection", () => {
    const ticket = Ticket.create({
      id: 't1',
      companyId: 'c1',
      userId: 'u1',
      source: new SourceMessage('WHATSAPP', 'wamid.1'),
      beforeConnection: true,
    });
    expect(asRow(ticket).connectionWaitUserId).toBe('u1');
    expect(toTicket(asRow(ticket)).state).toEqual({
      status: 'RECEIVED',
      beforeConnection: true,
    });

    ticket.awaitConnection(invoiceDetails);
    expect(asRow(ticket).connectionWaitUserId).toBe('u1');

    ticket.restartReading();
    expect(asRow(ticket).connectionWaitUserId).toBeNull();
  });

  it('round-trips a MATCHED ticket with all its data', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();
    ticket.recordPennylaneImport(pennylaneInfo);
    ticket.matchTransaction();
    ticket.markReactionAsDisplayed('IMPORTED');

    const restored = toTicket(asRow(ticket));

    expect(restored.state).toEqual(ticket.state);
    expect(restored.validatedAt).toEqual(ticket.validatedAt);
    expect(restored.displayedReaction).toBe('IMPORTED');
    expect(restored.caption).toBe('lunch');
  });

  it('round-trips an AWAITING_CONNECTION ticket with what was read', () => {
    const ticket = newTicket();
    ticket.awaitConnection(invoiceDetails);
    expect(toTicket(asRow(ticket)).state).toEqual(ticket.state);
  });

  it('round-trips an IMPORTING ticket', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();
    expect(toTicket(asRow(ticket)).state).toEqual(ticket.state);
  });

  it('round-trips a MANUAL ticket with its error code', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();
    ticket.recordPennylaneImport(pennylaneInfo);
    ticket.requireManualMatching('TICKET_NO_MATCH_IN_TIME');

    const row = asRow(ticket);
    expect(row.errorCode).toBe('TICKET_NO_MATCH_IN_TIME');
    expect(toTicket(row).state).toEqual(ticket.state);
    expect(() =>
      toTicket({ ...row, errorCode: 'PENNYLANE_UNAVAILABLE' }),
    ).toThrow(
      /status MANUAL but errorCode "PENNYLANE_UNAVAILABLE" is not one of its codes/,
    );
  });

  it('round-trips a FAILED ticket, with or without invoiceDetails', () => {
    const early = newTicket();
    early.fail('RECEIPT_UNREADABLE');
    expect(toTicket(asRow(early)).state).toEqual(early.state);

    const late = newTicket();
    late.recordInvoiceDetails(invoiceDetails);
    late.fail('PENNYLANE_UNAVAILABLE');
    const row = asRow(late);
    expect(row.errorCode).toBe('PENNYLANE_UNAVAILABLE');
    expect(toTicket(row).state).toEqual(late.state);
    // a text, not a code
    expect(() =>
      toTicket({ ...row, errorCode: 'Pennylane unavailable' }),
    ).toThrow(/status FAILED but errorCode "Pennylane unavailable"/);
  });

  it('rejects a row whose columns do not match its status', () => {
    const row: TicketRow = {
      ...asRow(newTicket()),
      status: 'MATCHED',
    };
    expect(() => toTicket(row)).toThrow(InconsistentTicketRowError);
    expect(() => toTicket(row)).toThrow(/status MATCHED but supplierName/);
  });

  it('rejects VAT lines that are not a list of VAT lines', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    const row = asRow(ticket);

    expect(() => toTicket({ ...row, vatLines: [] })).toThrow(
      /vatLines is not a list of VAT lines/,
    );
    expect(() => toTicket({ ...row, vatLines: [{ rate: 20 }] })).toThrow(
      InconsistentTicketRowError,
    );
  });
});
