import { InvalidInvoiceDetailsError } from '../errors/invalid-invoice-details.error.js';
import { InvoiceDetails, type InvoiceDetailsProps } from './invoice-details.js';

const props = (
  overrides: Partial<InvoiceDetailsProps> = {},
): InvoiceDetailsProps => ({
  supplier: {
    name: 'Acme',
    vatNumber: null,
    registrationNumber: null,
    pennylaneId: null,
  },
  issuedOn: new Date('2026-11-01'),
  dueOn: new Date('2026-11-01'),
  totalCents: 120,
  vatCents: 20,
  vatRateBasisPoints: 2000,
  currency: 'EUR',
  ...overrides,
});

describe('InvoiceDetails', () => {
  it('rejects VAT above the total', () => {
    expect(
      () => new InvoiceDetails(props({ totalCents: 100, vatCents: 200 })),
    ).toThrow(InvalidInvoiceDetailsError);
  });

  it.each([-1, 10_001, 5.5])('rejects the VAT rate %s', (rate) => {
    expect(
      () => new InvoiceDetails(props({ vatRateBasisPoints: rate })),
    ).toThrow(InvalidInvoiceDetailsError);
  });

  it('rejects a due date before the issue date', () => {
    expect(
      () => new InvoiceDetails(props({ dueOn: new Date('2026-10-31') })),
    ).toThrow(InvalidInvoiceDetailsError);
  });

  it('accepts a receipt without a printed VAT rate', () => {
    expect(
      new InvoiceDetails(props({ vatCents: 0, vatRateBasisPoints: null }))
        .vatRateBasisPoints,
    ).toBeNull();
  });
});
