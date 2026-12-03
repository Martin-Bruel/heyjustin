import { addDays, formatDay, parseDay } from './calendar-day.util.js';

describe('calendar days', () => {
  it('reads a day at UTC midnight, and writes it back', () => {
    const day = parseDay(' 2026-11-20 ');

    expect(day).toEqual(new Date('2026-11-20T00:00:00Z'));
    expect(formatDay(day!)).toBe('2026-11-20');
  });

  it.each([null, '', '20/11/2026', '2026-11-20T10:00', '2026-02-30'])(
    'reads no day from %o',
    (text) => {
      expect(parseDay(text)).toBeNull();
    },
  );

  it('adds days across months and years, and subtracts them', () => {
    expect(addDays(new Date('2026-12-25'), 10)).toEqual(new Date('2027-01-04'));
    expect(addDays(new Date('2026-03-02'), -3)).toEqual(new Date('2026-02-27'));
  });

  it('keeps the time of day', () => {
    expect(addDays(new Date('2026-11-20T10:00:00Z'), 1)).toEqual(
      new Date('2026-11-21T10:00:00Z'),
    );
  });
});
