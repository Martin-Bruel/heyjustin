import { fromCents } from '../../utils/index.js';

/**
 * How values show up in the messages to users, the same on every channel:
 * English, amounts and dates in the en-GB format (day first, e.g.
 * 01/11/2026 and €1,234.56).
 */

const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' });

const percentFormat = new Intl.NumberFormat('en-GB', {
  style: 'percent',
  maximumFractionDigits: 2,
});

/** 01/11/2026: calendar dates are stored at UTC midnight, shown as such. */
export function formatDate(date: Date): string {
  return dateFormat.format(date);
}

/** €1,234.56 */
export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(
    fromCents(cents),
  );
}

/** 550 → 5.5% */
export function formatPercent(basisPoints: number): string {
  return percentFormat.format(basisPoints / 10_000);
}
