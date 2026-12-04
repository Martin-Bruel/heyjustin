import {
  InvoiceDetails,
  type InvoiceDetailsProps,
} from '../models/invoice-details.js';
import { formatValidationRecap } from './recap.message.js';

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

describe('the recap', () => {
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

  it('ends the recap with the summary command', () => {
    expect(formatValidationRecap(invoiceDetailsWith())).toMatch(
      /Send "summary" anytime to see what became of your receipts\.$/,
    );
  });
});
