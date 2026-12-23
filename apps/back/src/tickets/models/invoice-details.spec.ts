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
  vatLines: [{ rateBasisPoints: 2000, netCents: 100, vatCents: 20 }],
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
      () =>
        new InvoiceDetails(
          props({
            vatLines: [{ rateBasisPoints: rate, netCents: 100, vatCents: 20 }],
          }),
        ),
    ).toThrow(InvalidInvoiceDetailsError);
  });

  it('rejects an invoice without a VAT line', () => {
    expect(() => new InvoiceDetails(props({ vatLines: [] }))).toThrow(
      InvalidInvoiceDetailsError,
    );
  });

  it('rejects VAT lines that do not add up to the totals', () => {
    expect(
      () =>
        new InvoiceDetails(
          props({
            vatLines: [
              { rateBasisPoints: 2000, netCents: 50, vatCents: 10 },
              { rateBasisPoints: 1000, netCents: 40, vatCents: 4 },
            ],
          }),
        ),
    ).toThrow(InvalidInvoiceDetailsError);
  });

  it('rejects a due date before the issue date', () => {
    expect(
      () => new InvoiceDetails(props({ dueOn: new Date('2026-10-31') })),
    ).toThrow(InvalidInvoiceDetailsError);
  });

  it('accepts several VAT rates adding up to the totals', () => {
    const vatLines = [
      { rateBasisPoints: 2000, netCents: 50, vatCents: 10 },
      { rateBasisPoints: 1000, netCents: 50, vatCents: 5 },
    ];

    expect(
      new InvoiceDetails(props({ totalCents: 115, vatCents: 15, vatLines }))
        .vatLines,
    ).toEqual(vatLines);
  });

  it('accepts a negative line, a discount, when the totals stay positive', () => {
    const vatLines = [
      { rateBasisPoints: 0, netCents: -10, vatCents: 0 },
      { rateBasisPoints: 2000, netCents: 100, vatCents: 20 },
    ];

    expect(
      new InvoiceDetails(props({ totalCents: 110, vatCents: 20, vatLines }))
        .vatLines,
    ).toEqual(vatLines);
  });
});
