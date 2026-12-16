import {
  InvoiceDetails,
  type InvoiceDetailsProps,
} from '../models/invoice-details.js';
import { PennylaneInfo } from '../models/pennylane-info.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import { isSummaryCommand, summaryMessage } from './summary.message.js';

/** The summary, as an English user reads it. */
const englishSummary = (tickets: Ticket[], since: Date) =>
  summaryMessage(tickets, since, 'en');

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
    vatLines: [{ rateBasisPoints: 2000, netCents: 102880, vatCents: 20576 }],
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
    else if (status === 'FAILED') {
      // validated, its import failed
      ticket.startImport();
      ticket.fail('PENNYLANE_UNAVAILABLE');
    } else {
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
    const summary = englishSummary(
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

  it('leaves out the failures before the validation, told at once', () => {
    const unread = Ticket.create({
      id: 't-unread',
      companyId: 'c1',
      userId: 'u1',
      source: new SourceMessage('DISCORD', 'm-unread'),
    });
    unread.fail('TICKET_READING_UNEXPECTED');
    const recapNotSent = Ticket.create({
      id: 't-recap',
      companyId: 'c1',
      userId: 'u1',
      source: new SourceMessage('DISCORD', 'm-recap'),
    });
    recapNotSent.recordInvoiceDetails(invoiceDetailsWith());
    recapNotSent.fail('TICKET_RECAP_NOT_SENT');

    expect(englishSummary([unread, recapNotSent], since)).toBe(
      '📋 Since 25/11/2026: nothing new.',
    );
  });

  it('shows 5 tickets per group at most', () => {
    const summary = englishSummary(
      Array.from({ length: 7 }, () => ticketIn('MATCHED')),
      since,
    );

    expect(summary).toContain('✅ Matched with a bank payment (7)');
    expect(summary.match(/^• easyJet/gm)).toHaveLength(5);
    expect(summary).toContain('• … and 2 more');
  });

  it('says when nothing changed, leaving out cancelled tickets', () => {
    expect(englishSummary([ticketIn('CANCELLED')], since)).toBe(
      '📋 Since 25/11/2026: nothing new.',
    );
  });

  it('writes the summary in French', () => {
    const summary = summaryMessage(
      [ticketIn('MANUAL'), ticketIn('FAILED')],
      since,
      'fr',
    );

    expect(summary).toBe(
      [
        '📋 Depuis le 25/11/2026',
        '',
        '⚠️ À rapprocher par votre comptable (1)',
        '• easyJet Airline Company Limited · 1\u202f234,56\u00a0€ · 01/11/2026 : aucun paiement bancaire trouvé 10 jours après son échéance',
        '',
        '❌ Non importés, merci de les renvoyer (1)',
        '• easyJet Airline Company Limited · 1\u202f234,56\u00a0€ · 01/11/2026 : Pennylane est indisponible',
      ].join('\n'),
    );
  });

  it('recognizes the command of every language, whatever the case, spaces and accents', () => {
    for (const text of [
      'summary',
      '  Summary ',
      'résumé',
      'RÉSUMÉ',
      'resume',
    ]) {
      expect(isSummaryCommand(text)).toBe(true);
    }
    expect(isSummaryCommand('summary please')).toBe(false);
    expect(isSummaryCommand(null)).toBe(false);
  });
});
