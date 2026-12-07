import {
  InvoiceDetails,
  type InvoiceDetailsProps,
} from '../models/invoice-details.js';
import { PennylaneInfo } from '../models/pennylane-info.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import { formatSummary } from './summary.message.js';

const invoiceDetailsWith = (
  overrides: Partial<InvoiceDetailsProps> = {},
): InvoiceDetails =>
  new InvoiceDetails({
    supplier: {
      name: 'easyJet Airline Company Limited',
      vatNumber: null,
      registrationNumber: null,
      pennylaneId: null,
    },
    issuedOn: new Date('2026-11-01'),
    dueOn: new Date('2026-11-01'),
    totalCents: 123456,
    vatCents: 20576,
    vatRateBasisPoints: 2000,
    currency: 'EUR',
    ...overrides,
  });

describe('the summary', () => {
  let nextId = 1;
  /** A ticket of easyJet's invoice, taken to `status`. */
  const ticketIn = (
    status: 'MATCHED' | 'MANUAL' | 'PENDING_MATCH' | 'FAILED' | 'CANCELLED',
    details = invoiceDetailsWith({ dueOn: new Date('2026-12-01') }),
  ) => {
    const ticket = Ticket.create({
      id: `t${nextId}`,
      companyId: 'c1',
      userId: 'u1',
      source: new SourceMessage('DISCORD', `m${nextId++}`),
    });
    ticket.recordInvoiceDetails(details);
    if (status === 'CANCELLED') ticket.cancel();
    else if (status === 'FAILED') ticket.fail('PENNYLANE_UNAVAILABLE');
    else {
      ticket.startImport();
      ticket.recordPennylaneImport(new PennylaneInfo(1, 2, new Date()));
      if (status === 'MATCHED') ticket.matchTransaction();
      if (status === 'MANUAL')
        ticket.requireManualMatching('TICKET_NO_MATCH_IN_TIME');
    }
    return ticket;
  };
  const since = new Date('2026-11-25');

  it('groups the tickets by what became of them, with why and when due', () => {
    const summary = formatSummary(
      [
        ticketIn('PENDING_MATCH'),
        ticketIn('MATCHED'),
        ticketIn('MANUAL'),
        ticketIn('FAILED'),
      ],
      since,
    );

    expect(summary).toBe(
      [
        '📋 Since 25/11/2026',
        '',
        '✅ Matched with a bank payment (1)',
        '• easyJet Airline Company Limited · €1,234.56 · 01/11/2026',
        '',
        '⚠️ To be matched by your accountant (1)',
        '• easyJet Airline Company Limited · €1,234.56 · 01/11/2026: no bank payment found by 10 days after its due date',
        '',
        '📥 In Pennylane, waiting for the payment (1)',
        '• easyJet Airline Company Limited · €1,234.56 · 01/11/2026 · due 01/12/2026',
        '',
        '❌ Not imported, please send them again (1)',
        '• easyJet Airline Company Limited · €1,234.56 · 01/11/2026: Pennylane unavailable',
      ].join('\n'),
    );
  });

  it('names a receipt that failed before its reading by its sending day', () => {
    const ticket = Ticket.restore({
      id: 't-unread',
      companyId: 'c1',
      userId: 'u1',
      source: new SourceMessage('DISCORD', 'm-unread'),
      caption: null,
      state: {
        status: 'FAILED',
        errorCode: 'TICKET_READING_UNEXPECTED',
        invoiceDetails: null,
      },
      displayedReaction: 'FAILED',
      createdAt: new Date('2026-11-28T09:00:00Z'),
    });

    expect(formatSummary([ticket], since)).toContain(
      '• Receipt sent on 28/11/2026: Could not read the receipt',
    );
  });

  it('shows 5 tickets per group at most', () => {
    const summary = formatSummary(
      Array.from({ length: 7 }, () => ticketIn('MATCHED')),
      since,
    );

    expect(summary).toContain('✅ Matched with a bank payment (7)');
    expect(summary.match(/^• easyJet/gm)).toHaveLength(5);
    expect(summary).toContain('• … and 2 more');
  });

  it('says when nothing changed, leaving out cancelled tickets', () => {
    expect(formatSummary([ticketIn('CANCELLED')], since)).toBe(
      '📋 Since 25/11/2026: nothing new.',
    );
  });
});
