/**
 * Amounts are kept in integer cents of their currency, exact where floats are
 * not; in currency units (12.5) or decimal strings ("12.50") only at the
 * edges (the AI, an API, a message).
 */

/** 12.5 → 1250, rounded: 19.99 is 1998.9999… in binary. */
export function toCents(units: number): number {
  const cents = Math.round(units * 100);
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`Not an amount: ${units}`);
  }
  return cents;
}

/** 1250 → 12.5, to display (Intl.NumberFormat). */
export function fromCents(cents: number): number {
  return cents / 100;
}

/**
 * 1250 → "12.50", -88 → "-0.88" (a discount line), as APIs want decimal
 * strings; computed on integers.
 */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('amount must be an integer of cents');
  }
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  return `${sign}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}
