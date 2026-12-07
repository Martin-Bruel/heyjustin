import { ReceiptRejectedError } from '../errors/receipt-rejected.error.js';
import {
  type ReceiptReading,
  receiptReadingSchema,
  toExtraction,
} from './receipt-reading.js';

function reading(overrides: Partial<ReceiptReading> = {}): ReceiptReading {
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
    vatRates: [20],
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
      vatRateBasisPoints: 2000,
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
    expect(rejection({ vatAmount: 0, vatRates: [] }).code).toBe(
      'RECEIPT_NO_VAT_RATE',
    );
  });

  it('keeps the VAT rate in basis points, exact for decimal rates', () => {
    expect(
      toExtraction(reading({ vatRates: [5.5], vatAmount: 64.36 }))
        .vatRateBasisPoints,
    ).toBe(550);
  });

  it.each([
    [{ supplierName: null }, 'RECEIPT_MISSING_SUPPLIER'],
    [{ supplierName: '  ' }, 'RECEIPT_MISSING_SUPPLIER'],
    [{ totalAmount: null }, 'RECEIPT_MISSING_TOTAL'],
    [{ vatAmount: null }, 'RECEIPT_MISSING_VAT'],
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
