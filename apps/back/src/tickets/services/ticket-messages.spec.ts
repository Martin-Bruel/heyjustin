import {
  InvoiceDetails,
  type InvoiceDetailsProps,
} from '../models/invoice-details.js';
import {
  formatManualMatching,
  formatValidationRecap,
} from './ticket-messages.js';

describe('ticket messages', () => {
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

  it('formats the recap in English, with day-first dates', () => {
    const recap = formatValidationRecap(invoiceDetailsWith());

    expect(recap).toContain(
      'Supplier: easyJet Airline Company Limited (new in Pennylane)',
    );
    expect(recap).toContain('Date: 01/11/2026');
    expect(recap).toContain('Total (incl. VAT): €1,234.56');
    expect(recap).toContain('VAT (20%): €205.76');
    // paid at once: no due date
    expect(recap).not.toContain('Due');
  });

  it('shows the due date of an invoice paid later', () => {
    const recap = formatValidationRecap(
      invoiceDetailsWith({ dueOn: new Date('2026-12-01') }),
    );

    expect(recap).toContain('Date: 01/11/2026\nDue: 01/12/2026');
  });

  it('shows the existing supplier under its Pennylane name', () => {
    const recap = formatValidationRecap(
      invoiceDetailsWith({
        supplier: {
          // as Pennylane has it
          pennylaneId: 1,
          name: 'easyJet',
          vatNumber: null,
          registrationNumber: null,
        },
      }),
    );

    expect(recap).toContain('Supplier: easyJet (existing in Pennylane)');
  });

  it('shows decimal VAT rates, and no rate when none is printed', () => {
    const recap = (vatRateBasisPoints: number | null) =>
      formatValidationRecap(
        invoiceDetailsWith({
          totalCents: 1055,
          vatCents: 55,
          vatRateBasisPoints,
        }),
      );

    expect(recap(550)).toContain('VAT (5.5%): €0.55');
    expect(recap(null)).toContain('VAT: €0.55');
  });

  it('tells why a receipt is matched by hand, and not to send it again', () => {
    expect(formatManualMatching('invoice_not_in_pennylane')).toContain(
      'no longer in Pennylane',
    );
    expect(formatManualMatching('no_match_in_time')).toContain(
      'within 10 days',
    );
    expect(formatManualMatching('no_match_in_time')).toContain(
      'no need to send it again',
    );
  });
});
