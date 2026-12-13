/**
 * Money is handled as integer paisa in application code so sums are exact,
 * and as NUMERIC(18,2) strings in the database and the API.
 */

const MAX_PAISA = Number.MAX_SAFE_INTEGER;

/** "1234.5" | 1234.5 → 123450. Rejects more than 2 decimals, NaN and unsafe sizes. */
export function toPaisa(value: string | number): number {
  const s = typeof value === "number" ? value.toString() : value.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new RangeError(`Not a valid money amount: ${value}`);
  const negative = s.startsWith("-");
  const [whole, frac = ""] = s.replace("-", "").split(".");
  const paisa = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(paisa) || paisa > MAX_PAISA) throw new RangeError(`Amount too large: ${value}`);
  return negative ? -paisa : paisa;
}

/** 123450 → "1234.50" */
export function fromPaisa(paisa: number): string {
  const negative = paisa < 0;
  const abs = Math.abs(paisa);
  const s = `${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return negative ? `-${s}` : s;
}

/**
 * qty × rate rounded half away from zero to whole paisa. qty and rate are decimal
 * strings (up to 4 and 6 places); the multiplication is done in BigInt so it is exact.
 */
export function lineAmountPaisa(qty: string, rate: string): number {
  const scale = (s: string, places: number) => {
    const [w, f = ""] = s.split(".");
    return BigInt(w + f.padEnd(places, "0").slice(0, places));
  };
  const product = scale(qty, 4) * scale(rate, 6); // scaled by 10^10
  const divisor = 10n ** 8n; // → paisa (10^2)
  const q = product / divisor;
  const r = product % divisor;
  return Number(r * 2n >= divisor ? q + 1n : q);
}
