/**
 * Date-only helpers for `yyyy-MM-dd` strings (C# DateOnly ↔ p-datepicker Date).
 * Always use local date components — never `toISOString()`, which converts to UTC first and
 * shifts the day for UTC+8 users.
 */

/** `Date` → `'yyyy-MM-dd'` using local components. */
export function toIsoDate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** `'yyyy-MM-dd'` → local-midnight `Date`; null / malformed → null. */
export function parseIsoDate(s: string | null | undefined): Date | null {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})/.exec(s) : null;
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return isNaN(d.getTime()) ? null : d;
}

/** Like parseIsoDate, but only an exact 'yyyy-MM-dd' that is a real date ('2026-02-31' → null): for URL input. */
export function parseIsoDateExact(s: string | null | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = parseIsoDate(s);
  return d && toIsoDate(d) === s ? d : null;
}

/** Today in Taipei (UTC+8) as a local-midnight Date, whatever the browser's time zone. */
export function taipeiToday(now: Date = new Date()): Date {
  const t = new Date(now.getTime() + 8 * 3_600_000);
  return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
}

/** Same calendar day `years` later; Feb 29 falls back to Feb 28 in a non-leap year. */
export function addYears(d: Date, years: number): Date {
  const result = new Date(d.getFullYear() + years, d.getMonth(), d.getDate());
  if (result.getMonth() !== d.getMonth()) result.setDate(0); // rolled into March → last day of Feb
  return result;
}

/** Today at local midnight. */
export function today(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Same time of day `days` later (negative = earlier); calendar-based, so DST-safe. */
export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** Monday (local midnight) of the Monday–Sunday week containing `d`. */
export function startOfWeek(d: Date): Date {
  return addDays(d, -((d.getDay() + 6) % 7));
}
