import { addYears, parseIsoDate, toIsoDate, today } from './date.util';

describe('date.util', () => {
  it('toIsoDate() uses local components (no UTC shift at local midnight)', () => {
    expect(toIsoDate(new Date(2026, 0, 1))).toBe('2026-01-01');
    expect(toIsoDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('parseIsoDate() returns local midnight, or null for blank / malformed input', () => {
    const d = parseIsoDate('2026-03-09')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 9, 0]);
    expect(parseIsoDate(null)).toBeNull();
    expect(parseIsoDate('')).toBeNull();
    expect(parseIsoDate('03/09/2026')).toBeNull();
  });

  it('round-trips', () => {
    expect(toIsoDate(parseIsoDate('2024-02-29')!)).toBe('2024-02-29');
  });

  it('addYears() keeps the day, and maps Feb 29 to Feb 28 in a non-leap year', () => {
    expect(toIsoDate(addYears(new Date(2026, 4, 15), 10))).toBe('2036-05-15');
    expect(toIsoDate(addYears(new Date(2024, 1, 29), 10))).toBe('2034-02-28');
    expect(toIsoDate(addYears(new Date(2024, 1, 29), 4))).toBe('2028-02-29');
  });

  it('today() is local midnight', () => {
    const t = today();
    expect([t.getHours(), t.getMinutes(), t.getSeconds()]).toEqual([0, 0, 0]);
    expect(t.getDate()).toBe(new Date().getDate());
  });
});
