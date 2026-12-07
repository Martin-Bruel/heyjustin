import { VALUE_FORMAT_BY_LANGUAGE } from './value-format.js';

/** French: a narrow no-break space between thousands, a no-break space before a unit. */
const NARROW_NBSP = '\u202f';
const NBSP = '\u00a0';

describe('ValueFormat', () => {
  const { en, fr } = VALUE_FORMAT_BY_LANGUAGE;

  it('shows calendar dates day first, as stored (UTC midnight)', () => {
    const day = new Date('2026-11-01');

    expect(en.date(day)).toBe('01/11/2026');
    expect(fr.date(day)).toBe('01/11/2026');
  });

  it('shows amounts in cents the way each language writes them', () => {
    expect(en.money(123456, 'EUR')).toBe('€1,234.56');
    expect(fr.money(123456, 'EUR')).toBe(`1${NARROW_NBSP}234,56${NBSP}€`);
  });

  it('shows rates in basis points, decimals kept', () => {
    expect(en.percent(550)).toBe('5.5%');
    expect(fr.percent(550)).toBe(`5,5${NBSP}%`);
  });
});
