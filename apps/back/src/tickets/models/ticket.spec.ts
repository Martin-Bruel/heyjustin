import { SourceMessage } from './source-message.js';
import { Ticket } from './ticket.js';
import { InvoiceDetails } from './invoice-details.js';
import { PennylaneInfo } from './pennylane-info.js';
import { InvalidTicketTransitionError } from '../errors/invalid-ticket-transition.error.js';

const newTicket = () =>
  Ticket.create({
    id: 't1',
    companyId: 'c1',
    userId: 'u1',
    source: new SourceMessage('WHATSAPP', 'wamid.1'),
  });

const invoiceDetails = new InvoiceDetails({
  supplier: {
    name: 'Acme',
    vatNumber: null,
    registrationNumber: null,
    pennylaneId: null,
  },
  issuedOn: new Date('2026-11-01'),
  dueOn: new Date('2026-11-01'),
  totalCents: 1200,
  vatCents: 200,
  vatLines: [{ rateBasisPoints: 2000, netCents: 1000, vatCents: 200 }],
  currency: 'EUR',
});
const pennylaneInfo = new PennylaneInfo(1, 2, new Date('2026-11-21T10:00:00Z'));

describe('Ticket lifecycle', () => {
  it('starts as RECEIVED', () => {
    expect(newTicket().status).toBe('RECEIVED');
  });

  it('goes through the happy path and keeps data along the way', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();
    ticket.recordPennylaneImport(pennylaneInfo);
    ticket.matchTransaction();

    expect(ticket.state).toEqual({
      status: 'MATCHED',
      invoiceDetails,
      pennylaneInfo,
    });
  });

  it('can fail before invoiceDetails, without invoiceDetails data', () => {
    const ticket = newTicket();
    ticket.fail('RECEIPT_UNREADABLE');
    expect(ticket.state).toEqual({
      status: 'FAILED',
      errorCode: 'RECEIPT_UNREADABLE',
      invoiceDetails: null,
    });
  });

  it('can fail after invoiceDetails, keeping the invoiceDetails', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.fail('PENNYLANE_UNAVAILABLE');
    expect(ticket.state).toEqual({
      status: 'FAILED',
      errorCode: 'PENNYLANE_UNAVAILABLE',
      invoiceDetails,
    });
  });

  describe('before the company connects Pennylane (decision 034)', () => {
    it('waits for the connection with what was read, then is read again', () => {
      const ticket = newTicket();
      ticket.awaitConnection(invoiceDetails);
      expect(ticket.state).toEqual({
        status: 'AWAITING_CONNECTION',
        invoiceDetails,
      });

      ticket.restartReading();
      expect(ticket.state).toEqual({
        status: 'RECEIVED',
        beforeConnection: false,
      });
    });

    it("holds its user's waiting place from its reception until read again", () => {
      const ticket = Ticket.create({
        id: 't1',
        companyId: 'c1',
        userId: 'u1',
        source: new SourceMessage('WHATSAPP', 'wamid.1'),
        beforeConnection: true,
      });
      // being read
      expect(ticket.isWaitingForConnection).toBe(true);

      ticket.awaitConnection(invoiceDetails);
      expect(ticket.isWaitingForConnection).toBe(true);

      ticket.restartReading();
      expect(ticket.isWaitingForConnection).toBe(false);
    });

    it('frees the place when it fails, and never holds one once connected', () => {
      const waiting = Ticket.create({
        id: 't1',
        companyId: 'c1',
        userId: 'u1',
        source: new SourceMessage('WHATSAPP', 'wamid.1'),
        beforeConnection: true,
      });
      waiting.fail('RECEIPT_UNREADABLE');
      expect(waiting.isWaitingForConnection).toBe(false);

      expect(newTicket().isWaitingForConnection).toBe(false);
    });

    it('waits 23 hours at most, within the WhatsApp window', () => {
      const ticket = newTicket();
      expect(ticket.connectionExpiresAt.getTime()).toBe(
        ticket.createdAt.getTime() + 23 * 60 * 60 * 1000,
      );
    });

    it('can fail while waiting, keeping what was read', () => {
      const ticket = newTicket();
      ticket.awaitConnection(invoiceDetails);
      ticket.fail('TICKET_CONNECTION_EXPIRED');
      expect(ticket.state).toEqual({
        status: 'FAILED',
        errorCode: 'TICKET_CONNECTION_EXPIRED',
        invoiceDetails,
      });
    });

    it('is never validated before it is read again', () => {
      const ticket = newTicket();
      ticket.awaitConnection(invoiceDetails);
      expect(() => ticket.startImport()).toThrow(InvalidTicketTransitionError);
    });
  });

  it('records when the user validated it', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    expect(ticket.validatedAt).toBeNull();

    ticket.startImport();
    expect(ticket.validatedAt).toBeInstanceOf(Date);
  });

  it('tells when it awaits its bank transaction', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();
    expect(ticket.isPendingMatch()).toBe(false);

    ticket.recordPennylaneImport(pennylaneInfo);
    expect(ticket.isPendingMatch()).toBe(true);
    expect(ticket.pennylaneInvoiceId).toBe(2);
    expect(ticket.invoiceDetails).toBe(invoiceDetails);
  });

  it('has no Pennylane invoice before the import', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();

    expect(ticket.pennylaneInvoiceId).toBeNull();
  });

  describe('the bank matching dates (decision 022)', () => {
    /** Read with these dates, imported at that time. */
    const importedTicket = (
      issuedOn: string,
      dueOn: string,
      importedAt: string,
    ) => {
      const ticket = newTicket();
      ticket.recordInvoiceDetails(
        new InvoiceDetails({
          ...invoiceDetails,
          issuedOn: new Date(issuedOn),
          dueOn: new Date(dueOn),
        }),
      );
      ticket.startImport();
      ticket.recordPennylaneImport(
        new PennylaneInfo(1, 2, new Date(importedAt)),
      );
      return ticket;
    };

    it('looks for the payment from 3 days before the issue date to 10 days after the due date', () => {
      expect(
        importedTicket('2026-11-01', '2026-12-01', '2026-11-02T10:00:00Z')
          .paymentWindow,
      ).toEqual({
        from: new Date('2026-10-29'),
        to: new Date('2026-12-11'),
      });
    });

    it('goes MANUAL 10 days after the due date', () => {
      expect(
        importedTicket('2026-11-01', '2026-12-01', '2026-11-02T10:00:00Z')
          .manualMatchingAt,
      ).toEqual(new Date('2026-12-11'));
    });

    it('goes MANUAL 10 days after the import, when later (a receipt sent weeks after)', () => {
      expect(
        importedTicket('2026-10-01', '2026-10-01', '2026-11-20T10:00:00Z')
          .manualMatchingAt,
      ).toEqual(new Date('2026-11-30T10:00:00Z'));
    });

    it('has neither before they make sense', () => {
      const ticket = newTicket();
      expect(ticket.paymentWindow).toBeNull();

      ticket.recordInvoiceDetails(invoiceDetails);
      expect(ticket.paymentWindow).not.toBeNull();
      expect(ticket.manualMatchingAt).toBeNull();
    });
  });

  it('keeps the invoice details while importing, and can fail then', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();
    expect(ticket.state).toEqual({ status: 'IMPORTING', invoiceDetails });

    ticket.fail('PENNYLANE_UNAVAILABLE');
    expect(ticket.state).toEqual({
      status: 'FAILED',
      errorCode: 'PENNYLANE_UNAVAILABLE',
      invoiceDetails,
    });
  });

  it('is imported only after validation, and cancelled only before', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    expect(() => ticket.recordPennylaneImport(pennylaneInfo)).toThrow(
      InvalidTicketTransitionError,
    );
    ticket.startImport();
    expect(() => ticket.cancel()).toThrow(InvalidTicketTransitionError);
    expect(() => ticket.startImport()).toThrow(InvalidTicketTransitionError);
  });

  it('rejects a transition from a status not listed in TICKET_TRANSITIONS', () => {
    const ticket = newTicket();
    expect(() => ticket.matchTransaction()).toThrow(
      InvalidTicketTransitionError,
    );
  });

  it('cannot leave a final status', () => {
    const ticket = newTicket();
    ticket.markAsDuplicate();
    expect(() => ticket.recordInvoiceDetails(invoiceDetails)).toThrow(
      InvalidTicketTransitionError,
    );
  });
});

describe('Ticket reaction', () => {
  it('shows no reaction until the import', () => {
    const ticket = newTicket();
    expect(ticket.expectedReaction).toBeNull();
    expect(ticket.isReactionOutdated).toBe(false);

    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();
    expect(ticket.expectedReaction).toBeNull();
  });

  it('is outdated after a transition until the reaction is displayed', () => {
    const ticket = newTicket();
    ticket.recordInvoiceDetails(invoiceDetails);
    ticket.startImport();
    ticket.recordPennylaneImport(pennylaneInfo);
    expect(ticket.expectedReaction).toBe('IMPORTED');
    expect(ticket.isReactionOutdated).toBe(true);

    ticket.markReactionAsDisplayed('IMPORTED');
    expect(ticket.isReactionOutdated).toBe(false);

    // the bank matching never changes the reaction (decision 023)
    ticket.matchTransaction();
    expect(ticket.isReactionOutdated).toBe(false);
  });
});
