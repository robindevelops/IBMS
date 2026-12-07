/**
 * Money helpers.
 *
 * The frontend uses JavaScript numbers rounded to 2 decimals for display and previews.
 * The backend is the authority for money: it uses exact decimals (PostgreSQL NUMERIC +
 * decimal.js), and every total shown before posting is re-calculated on the server.
 */

/** Round half away from zero to 2 decimals (paisa). */
export function round2(value: number): number {
  return roundTo(value, 2);
}

/** Round to a given number of decimals. */
export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  // Shift via exponent notation instead of multiplying, so 1.005 → 100.5 (not 100.49999…).
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const text = String(abs);
  // Very small/large numbers are already printed in exponent form; multiply directly.
  const shifted = text.includes("e") ? Math.round(abs * 10 ** decimals) : Math.round(Number(`${text}e${decimals}`));
  const result = (sign * shifted) / 10 ** decimals;
  return Object.is(result, -0) ? 0 : result;
}

export function sum<T>(items: readonly T[], pick: (item: T) => number): number {
  let total = 0;
  for (const item of items) total += pick(item);
  return round2(total);
}

/** Clamp a number into [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
