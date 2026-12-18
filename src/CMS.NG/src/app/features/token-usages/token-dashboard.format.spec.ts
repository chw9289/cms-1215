import { change, NONE, percent, points, tokens, usd } from './token-dashboard.format';

describe('token-dashboard.format', () => {
  it('formats amounts with $, thousands separators and 2 decimals', () => {
    expect(usd(1234.5)).toBe('$1,234.50');
    expect(usd(0)).toBe('$0.00');
    expect(usd(0.004)).toBe('$0.00');
    expect(usd(-10)).toBe('−$10.00');
    expect(usd(-0.001)).toBe('$0.00');
  });

  it('formats tokens as M and K with one decimal', () => {
    expect(tokens(46_900_000)).toBe('46.9M');
    expect(tokens(1_300)).toBe('1.3K');
    expect(tokens(950)).toBe('950');
  });

  it('formats shares as whole percentages', () => {
    expect(percent(0.918)).toBe('92%');
    expect(percent(0)).toBe('0%');
  });

  it('formats changes with an arrow and a sign', () => {
    expect(change(0.18)).toBe('▲+18%');
    expect(change(-0.25)).toBe('▼−25%');
    expect(change(0.001)).toBe('0%');
  });

  it('formats hit-rate changes in percentage points', () => {
    expect(points(0.04)).toBe('+4.0 pp');
    expect(points(-0.035)).toBe('−3.5 pp');
    expect(points(0)).toBe('0.0 pp');
  });

  it('shows null as —', () => {
    for (const f of [usd, tokens, percent, change, points]) expect(f(null)).toBe(NONE);
  });
});
