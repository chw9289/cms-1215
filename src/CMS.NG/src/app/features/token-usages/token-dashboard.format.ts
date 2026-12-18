/** Number formats of Token 使用量總覽. Null (a ratio whose denominator was 0) is always shown as —. */

export const NONE = '—';
const MINUS = '−';

/** $1,234.50; negative as −$1,234.50. */
export function usd(value: number | null | undefined): string {
  if (value == null) return NONE;
  const text = Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (value < 0 && text !== '0.00' ? MINUS : '') + '$' + text;
}

/** 46.9M, 1.3K, 950. */
export function tokens(value: number | null | undefined): string {
  if (value == null) return NONE;
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.round(value).toLocaleString('en-US');
}

/** A share or rate as a whole percentage: 0.918 → 92%. */
export function percent(ratio: number | null | undefined): string {
  if (ratio == null) return NONE;
  return `${Math.round(ratio * 100)}%`;
}

/** A change ratio with direction and sign: ▲+18%, ▼−25%, 0%. */
export function change(ratio: number | null | undefined): string {
  if (ratio == null) return NONE;
  const pct = Math.round(ratio * 100);
  if (pct > 0) return `▲+${pct}%`;
  if (pct < 0) return `▼${MINUS}${-pct}%`;
  return '0%';
}

/** A hit-rate change in percentage points: +4.0 pp, −3.5 pp. */
export function points(delta: number | null | undefined): string {
  if (delta == null) return NONE;
  const pp = Math.round(delta * 1000) / 10;
  if (pp === 0) return '0.0 pp';
  return `${pp > 0 ? '+' : MINUS}${Math.abs(pp).toFixed(1)} pp`;
}
