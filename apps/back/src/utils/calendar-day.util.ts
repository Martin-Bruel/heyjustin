/**
 * A calendar day (an issue date, a due date, the date of a bank transaction)
 * is a Date at UTC midnight: compared and added to like any Date, written
 * YYYY-MM-DD only at the edges (an API, the AI, the database).
 */

const DAY_FORMAT = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * "2026-11-20" → that day at UTC midnight; `null` when it is not a day that
 * exists ("2026-02-30", "20/11/2026").
 */
export function parseDay(text: string | null): Date | null {
  const match = text ? DAY_FORMAT.exec(text.trim()) : null;
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  // rejects 2026-02-30, which Date.UTC would roll over to March
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

/** A day at UTC midnight → "2026-11-20". */
export function formatDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The same time, `days` later (earlier when negative), in UTC. */
export function addDays(date: Date, days: number): Date {
  const later = new Date(date);
  later.setUTCDate(later.getUTCDate() + days);
  return later;
}
