import { fromCents } from '../utils/index.js';
import type { Localized } from './language.js';

/** How values show up in the messages of one language, on every channel. */
export class ValueFormat {
  private readonly dateFormat: Intl.DateTimeFormat;
  private readonly percentFormat: Intl.NumberFormat;

  constructor(private readonly locale: string) {
    this.dateFormat = new Intl.DateTimeFormat(locale, { timeZone: 'UTC' });
    this.percentFormat = new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 2,
    });
  }

  /** 01/11/2026: calendar dates are stored at UTC midnight, shown as such. */
  date(date: Date): string {
    return this.dateFormat.format(date);
  }

  /** en €1,234.56, fr 1 234,56 € */
  money(cents: number, currency: string): string {
    return new Intl.NumberFormat(this.locale, {
      style: 'currency',
      currency,
    }).format(fromCents(cents));
  }

  /** 550 → en 5.5%, fr 5,5 % */
  percent(basisPoints: number): string {
    return this.percentFormat.format(basisPoints / 10_000);
  }
}

export const VALUE_FORMAT_BY_LANGUAGE: Localized<ValueFormat> = {
  // day first, as the users of the English texts expect it (en-GB)
  en: new ValueFormat('en-GB'),
  fr: new ValueFormat('fr-FR'),
};
