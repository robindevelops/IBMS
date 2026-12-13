/**
 * Money from the API arrives as decimal strings ("40000.00"). Totals are added as
 * integer paisa so no floating-point drift creeps into figures shown to the owner.
 * Mirrors backend/src/platform/http/money.ts.
 */
export function toPaisa(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const s = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  const negative = s.startsWith("-");
  const [whole, frac = ""] = s.replace("-", "").split(".");
  const paisa = Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
  return negative ? -paisa : paisa;
}

export const fromPaisa = (paisa: number) => paisa / 100;

/** Decimal string → number of rupees, for display components. */
export const rs = (value: string | number | null | undefined) => fromPaisa(toPaisa(value));

/** Sum of decimal strings, exact. Returns rupees. */
export function sumRs<T>(rows: readonly T[], pick: (r: T) => string | number | null | undefined): number {
  return fromPaisa(rows.reduce((s, r) => s + toPaisa(pick(r)), 0));
}

/** Rupees as the API expects them: "1234.50". */
export function toAmount(rupees: number): string {
  const p = Math.round(rupees * 100);
  const abs = Math.abs(p);
  return `${p < 0 ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** qty × rate, rounded half-up to the paisa, computed exactly (same rule as the server). */
export function lineAmountPaisa(qty: string, rate: string): number | null {
  if (!/^\d+(\.\d{1,4})?$/.test(qty) || !/^\d+(\.\d{1,6})?$/.test(rate)) return null;
  const scale = (s: string, places: number) => {
    const [w, f = ""] = s.split(".");
    return BigInt(w + f.padEnd(places, "0").slice(0, places));
  };
  const product = scale(qty, 4) * scale(rate, 6);
  const divisor = BigInt(10) ** BigInt(8);
  const q = product / divisor;
  const r = product % divisor;
  return Number(r * BigInt(2) >= divisor ? q + BigInt(1) : q);
}
