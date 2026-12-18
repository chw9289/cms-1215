import { addDays, addYears, parseIsoDate, parseIsoDateExact, startOfWeek, taipeiToday, toIsoDate, today } from './date.util';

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

  it('addDays() crosses month and year boundaries', () => {
    expect(toIsoDate(addDays(new Date(2026, 2, 30), 3))).toBe('2026-04-02');
    expect(toIsoDate(addDays(new Date(2026, 0, 2), -3))).toBe('2025-12-30');
  });

  it('startOfWeek() returns the Monday of a Monday–Sunday week', () => {
    expect(toIsoDate(startOfWeek(new Date(2026, 2, 16)))).toBe('2026-03-16'); // Monday
    expect(toIsoDate(startOfWeek(new Date(2026, 2, 19)))).toBe('2026-03-16'); // Thursday
    expect(toIsoDate(startOfWeek(new Date(2026, 2, 22)))).toBe('2026-03-16'); // Sunday → previous Monday
    expect(toIsoDate(startOfWeek(new Date(2026, 0, 1)))).toBe('2025-12-29');  // across a year
  });
  it('parseIsoDateExact() takes only a real yyyy-MM-dd date', () => {
    expect(toIsoDate(parseIsoDateExact('2026-02-28')!)).toBe('2026-02-28');
    for (const bad of ['2026-02-31', '2026-2-1', '2026-02-28T00:00', 'x', '', null]) expect(parseIsoDateExact(bad)).toBeNull();
  });

  it('taipeiToday() is the date in UTC+8', () => {
    expect(toIsoDate(taipeiToday(new Date(Date.UTC(2026, 11, 31, 23, 30))))).toBe('2027-01-01');
    expect(toIsoDate(taipeiToday(new Date(Date.UTC(2026, 11, 31, 15, 59))))).toBe('2026-12-31');
  });
});
