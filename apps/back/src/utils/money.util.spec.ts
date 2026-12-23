import { formatCents, fromCents, toCents } from './money.util.js';

describe('money', () => {
  it.each([
    [12.5, 1250],
    [19.99, 1999],
    [-12.34, -1234],
    [0, 0],
  ])('turns %s units into %s cents, rounded', (units, cents) => {
    expect(toCents(units)).toBe(cents);
  });

  it('refuses what is not an amount', () => {
    expect(() => toCents(Number('n/a'))).toThrow(RangeError);
  });

  it('turns cents back into units', () => {
    expect(fromCents(1250)).toBe(12.5);
  });

  it.each([
    [1250, '12.50'],
    [5, '0.05'],
    [100000, '1000.00'],
    [-88, '-0.88'],
    [-1250, '-12.50'],
  ])('writes %s cents as %s', (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });

  it.each([12.5, Number.NaN])('refuses to write %s cents', (cents) => {
    expect(() => formatCents(cents)).toThrow(RangeError);
  });
});
