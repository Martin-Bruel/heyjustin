import { ReceiptRejectedError } from '../errors/receipt-rejected.error.js';
import {
  type ReceiptReading,
  receiptReadingSchema,
  toExtraction,
} from './receipt-reading.js';

/** A rate printed without its amounts, as on most single-rate receipts. */
const rateOnly = (rate: number) => ({
  rate,
  netAmount: null,
  vatAmount: null,
  grossAmount: null,
});

/**
 * A restaurant receipt: food at 10 %, alcohol at 20 %, 89.60 € with 9.51 €
 * of VAT, its breakdown printed per rate.
 */
const restaurant = (
  food: Partial<ReceiptReading['vatLines'][number]> = {},
  alcohol: Partial<ReceiptReading['vatLines'][number]> = {},
): Partial<ReceiptReading> => ({
  totalAmount: 89.6,
  vatAmount: 9.51,
  vatLines: [
    {
      rate: 10,
      netAmount: 65.08,
      vatAmount: 6.51,
      grossAmount: 71.59,
      ...food,
    },
    {
      rate: 20,
      netAmount: 15.01,
      vatAmount: 3,
      grossAmount: 18.01,
      ...alcohol,
    },
  ],
});

/**
 * A receipt at 20 %, its line the whole receipt: the total VAT included,
 * the total VAT, as the AI reports a single rate without a breakdown.
 */
function reading(overrides: Partial<ReceiptReading> = {}): ReceiptReading {
  const totalAmount =
    overrides.totalAmount === undefined ? 1234.56 : overrides.totalAmount;
  const vatAmount =
    overrides.vatAmount === undefined ? 205.76 : overrides.vatAmount;
  return {
    documentKind: 'receipt',
    receiptCount: 1,
    supplierName: 'Acme',
    supplierVatNumber: null,
    supplierRegistrationNumber: null,
    matchedSupplierId: null,
    issuedOn: '2026-11-01',
    dueOn: null,
    paymentTermDays: null,
    totalAmount: 1234.56,
    vatAmount: 205.76,
    vatLines: [
      { rate: 20, netAmount: null, vatAmount, grossAmount: totalAmount },
    ],
    currency: 'EUR',
    ...overrides,
  };
}

function rejection(overrides: Partial<ReceiptReading>): ReceiptRejectedError {
  try {
    toExtraction(reading(overrides));
  } catch (error) {
    expect(error).toBeInstanceOf(ReceiptRejectedError);
    return error as ReceiptRejectedError;
  }
  throw new Error('expected a rejection');
}

describe('toExtraction', () => {
  it('converts amounts to cents and the date to UTC midnight', () => {
    const extraction = toExtraction(reading());

    expect(extraction).toMatchObject({
      supplier: { pennylaneId: null, name: 'Acme' },
      totalCents: 123456,
      vatCents: 20576,
      currency: 'EUR',
      vatLines: [{ rateBasisPoints: 2000, netCents: 102880, vatCents: 20576 }],
    });
    expect(extraction.issuedOn.toISOString()).toBe('2026-11-01T00:00:00.000Z');
  });

  it('rounds amounts that are not exact in binary', () => {
    expect(
      toExtraction(reading({ totalAmount: 19.99, vatAmount: 3.33 })),
    ).toMatchObject({ totalCents: 1999, vatCents: 333 });
  });

  it('accepts invoices and normalizes text fields', () => {
    const extraction = toExtraction(
      reading({
        documentKind: 'invoice',
        supplierName: '  Acme  ',
        currency: 'eur',
      }),
    );
    expect(extraction).toMatchObject({
      supplier: { name: 'Acme' },
      currency: 'EUR',
    });
  });

  it('rejects a receipt without a printed VAT rate (decision 016)', () => {
    expect(rejection({ vatAmount: 0, vatLines: [] }).code).toBe(
      'RECEIPT_NO_VAT_RATE',
    );
  });

  it('keeps the VAT rate in basis points, exact for decimal rates', () => {
    expect(
      toExtraction(
        reading({
          vatAmount: 64.36,
          vatLines: [
            {
              rate: 5.5,
              netAmount: null,
              vatAmount: 64.36,
              grossAmount: 1234.56,
            },
          ],
        }),
      ).vatLines[0].rateBasisPoints,
    ).toBe(550);
  });

  describe('the VAT lines', () => {
    const vatLinesOf = (overrides: Partial<ReceiptReading>) =>
      toExtraction(reading(overrides)).vatLines;

    it('are one line for a single rate, its base its amount VAT included minus its VAT', () => {
      expect(vatLinesOf({})).toEqual([
        { rateBasisPoints: 2000, netCents: 102880, vatCents: 20576 },
      ]);
    });

    it('keep a rate printed twice as two lines', () => {
      expect(
        vatLinesOf({
          totalAmount: 3.5,
          vatAmount: 0.32,
          vatLines: [
            { rate: 10, netAmount: null, vatAmount: 0.18, grossAmount: 2 },
            { rate: 10, netAmount: null, vatAmount: 0.14, grossAmount: 1.5 },
          ],
        }),
      ).toEqual([
        { rateBasisPoints: 1000, netCents: 182, vatCents: 18 },
        { rateBasisPoints: 1000, netCents: 136, vatCents: 14 },
      ]);
    });

    it('are one per rate, from the breakdown printed', () => {
      expect(vatLinesOf(restaurant())).toEqual([
        { rateBasisPoints: 1000, netCents: 6508, vatCents: 651 },
        { rateBasisPoints: 2000, netCents: 1501, vatCents: 300 },
      ]);
    });

    it('take the base as the amount VAT included minus the VAT, when only that is printed', () => {
      expect(
        vatLinesOf(restaurant({ netAmount: null }, { netAmount: null })),
      ).toEqual([
        { rateBasisPoints: 1000, netCents: 6508, vatCents: 651 },
        { rateBasisPoints: 2000, netCents: 1501, vatCents: 300 },
      ]);
    });

    it('keep a discount printed as an exempt line as a negative line, its VAT 0 when not printed', () => {
      // a wholesaler's invoice: 5.5 % and 20 %, and a discount at EXO, its
      // VAT cell empty
      expect(
        vatLinesOf({
          totalAmount: 156.7,
          vatAmount: 12.34,
          vatLines: [
            { rate: 0, netAmount: -0.88, vatAmount: null, grossAmount: -0.88 },
            {
              rate: 5.5,
              netAmount: 115.24,
              vatAmount: 6.34,
              grossAmount: 121.58,
            },
            { rate: 20, netAmount: 30, vatAmount: 6, grossAmount: 36 },
          ],
        }),
      ).toEqual([
        { rateBasisPoints: 0, netCents: -88, vatCents: 0 },
        { rateBasisPoints: 550, netCents: 11524, vatCents: 634 },
        { rateBasisPoints: 2000, netCents: 3000, vatCents: 600 },
      ]);
    });

    it('add up the VAT of each rate when no total VAT is printed', () => {
      expect(
        toExtraction(reading({ ...restaurant(), vatAmount: null })).vatCents,
      ).toBe(951);
    });

    it('put a cent of rounding on the largest line, to add up exactly to the totals', () => {
      expect(vatLinesOf({ ...restaurant(), vatAmount: 9.52 })).toEqual([
        { rateBasisPoints: 1000, netCents: 6507, vatCents: 652 },
        { rateBasisPoints: 2000, netCents: 1501, vatCents: 300 },
      ]);
    });

    it.each([
      ['the VAT of a rate is not printed', restaurant({ vatAmount: null })],
      [
        'neither the base nor the amount VAT included of a rate is printed',
        restaurant({ netAmount: null, grossAmount: null }),
      ],
      [
        'the lines do not add up to the total',
        { ...restaurant(), totalAmount: 99.6 },
      ],
      ['a discount line was left out', { ...restaurant(), totalAmount: 88.72 }],
      [
        'a discount at 20 % has VAT that does not match its rate',
        {
          ...restaurant(),
          totalAmount: 78.6,
          vatAmount: 7.51,
          vatLines: [
            ...restaurant().vatLines!,
            { rate: 20, netAmount: -9, vatAmount: -2, grossAmount: -11 },
          ],
        },
      ],
      [
        'a base was read in the VAT included column',
        restaurant({ netAmount: 71.59 }),
      ],
      [
        'only the rates are printed',
        { vatLines: [rateOnly(10), rateOnly(20)] },
      ],
      ['a single rate comes without its amounts', { vatLines: [rateOnly(20)] }],
      [
        'the VAT does not match the rate',
        {
          vatLines: [
            {
              rate: 10,
              netAmount: null,
              vatAmount: 205.76,
              grossAmount: 1234.56,
            },
          ],
        },
      ],
    ])('refuse the receipt when %s', (_case, overrides) => {
      expect(rejection(overrides).code).toBe(
        'RECEIPT_VAT_BREAKDOWN_UNREADABLE',
      );
    });

    it('refuse the receipt when one of the rates is not French', () => {
      expect(rejection(restaurant({}, { rate: 19 })).code).toBe(
        'RECEIPT_FOREIGN_VAT_RATE',
      );
    });
  });

  it.each([
    [{ supplierName: null }, 'RECEIPT_MISSING_SUPPLIER'],
    [{ supplierName: '  ' }, 'RECEIPT_MISSING_SUPPLIER'],
    [{ totalAmount: null }, 'RECEIPT_MISSING_TOTAL'],
    [
      {
        vatAmount: null,
        vatLines: [
          { rate: 20, netAmount: null, vatAmount: null, grossAmount: 1234.56 },
        ],
      },
      'RECEIPT_MISSING_VAT',
    ],
    [{ issuedOn: null }, 'RECEIPT_MISSING_DATE'],
    [{ issuedOn: '01/11/2026' }, 'RECEIPT_MISSING_DATE'],
    [{ issuedOn: '2026-02-30' }, 'RECEIPT_MISSING_DATE'],
    [{ currency: null }, 'RECEIPT_MISSING_CURRENCY'],
    [{ currency: '€' }, 'RECEIPT_MISSING_CURRENCY'],
  ])('rejects a missing or unreadable field: %o', (overrides, code) => {
    expect(rejection(overrides).code).toBe(code);
  });

  it('rejects a VAT above the total', () => {
    expect(rejection({ totalAmount: 10, vatAmount: 20 }).code).toBe(
      'RECEIPT_VAT_ABOVE_TOTAL',
    );
  });

  it('never puts the read data in the message', () => {
    expect(
      rejection({ currency: 'Acme', issuedOn: '01/11/2026' }).message,
    ).not.toMatch(/Acme|01\/11/);
  });

  it('takes the supplier as printed, without a Pennylane id', () => {
    expect(
      toExtraction(
        reading({
          supplierName: '  Boulangerie Paul  ',
          supplierVatNumber: 'FR40123456789',
          supplierRegistrationNumber: '123456789',
        }),
      ).supplier,
    ).toEqual({
      pennylaneId: null,
      name: 'Boulangerie Paul',
      vatNumber: 'FR40123456789',
      registrationNumber: '123456789',
    });
  });

  describe('the due date', () => {
    const dueOnOf = (overrides: Partial<ReceiptReading>) =>
      toExtraction(reading(overrides)).dueOn.toISOString().slice(0, 10);

    it('is the issue date when no due date nor terms are printed: paid at once', () => {
      expect(dueOnOf({})).toBe('2026-11-01');
    });

    it('is the due date printed', () => {
      expect(dueOnOf({ dueOn: '2026-12-01', paymentTermDays: 45 })).toBe(
        '2026-12-01',
      );
    });

    it('is the issue date plus the terms printed, without a due date', () => {
      expect(dueOnOf({ paymentTermDays: 30 })).toBe('2026-12-01');
    });

    it.each([
      ['before the issue date', { dueOn: '2026-10-31' }],
      ['more than 90 days after it', { dueOn: '2027-02-01' }],
      ['not a date', { dueOn: '01/12/2026' }],
      ['negative terms', { paymentTermDays: -30 }],
    ])('drops a due date %s, not the receipt', (_case, overrides) => {
      expect(dueOnOf(overrides)).toBe('2026-11-01');
    });

    it('falls back on the terms when the due date printed is dropped', () => {
      expect(dueOnOf({ dueOn: '2026-10-31', paymentTermDays: 30 })).toBe(
        '2026-12-01',
      );
    });
  });
});

describe('receiptReadingSchema', () => {
  const parse = (overrides: Partial<ReceiptReading>) =>
    receiptReadingSchema.parse({ ...reading(), ...overrides });

  it('keeps identifiers in the imposed format', () => {
    expect(
      parse({
        supplierVatNumber: 'GB745360068',
        supplierRegistrationNumber: '123456789',
      }),
    ).toMatchObject({
      supplierVatNumber: 'GB745360068',
      supplierRegistrationNumber: '123456789',
    });
  });

  it('drops an identifier in another format, not the reading', () => {
    expect(
      parse({
        supplierVatNumber: 'fr 40 123.456.789',
        supplierRegistrationNumber: '123 456 789 00012',
      }),
    ).toMatchObject({
      supplierName: 'Acme',
      supplierVatNumber: null,
      supplierRegistrationNumber: null,
    });
  });
});
