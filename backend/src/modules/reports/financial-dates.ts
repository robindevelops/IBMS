/**
 * Calendar helpers for the financial reports. Dates are ISO strings (YYYY-MM-DD) and all
 * arithmetic is done in UTC so a day is always one day, whatever the server's time zone.
 */

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function monthEnd(iso: string): string {
  const [y, m] = iso.split("-").map(Number) as [number, number];
  return `${iso.slice(0, 7)}-${String(daysInMonth(y, m)).padStart(2, "0")}`;
}

export const isMonthEnd = (iso: string) => iso === monthEnd(iso);

/** Moves a date by whole months; the day is kept, or clamped to the end of a shorter month. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, daysInMonth(ny, nm))).padStart(2, "0")}`;
}

/**
 * The period to compare a range with:
 * - a range that starts on the 1st (a month, a quarter, a year, or month/year to date)
 *   is compared with the same calendar span that many months earlier, so "this month to
 *   the 14th" is compared with "last month to the 14th", and a whole month with the whole
 *   month before;
 * - any other range is compared with the same number of days just before it.
 */
export function previousRange(from: string, to: string): { from: string; to: string } {
  if (from.endsWith("-01")) {
    const [fy, fm] = from.split("-").map(Number) as [number, number];
    const [ty, tm] = to.split("-").map(Number) as [number, number];
    const months = ty * 12 + tm - (fy * 12 + fm) + 1;
    const pFrom = addMonths(from, -months);
    const shifted = addMonths(to, -months);
    return { from: pFrom, to: isMonthEnd(to) ? monthEnd(shifted) : shifted };
  }
  const length = daysBetween(from, to) + 1;
  return { from: addDays(from, -length), to: addDays(from, -1) };
}

export type Granularity = "day" | "week" | "month" | "year";

/** Monday of the week a date falls in (weeks run Monday–Sunday, as PostgreSQL's date_trunc). */
export function weekStart(iso: string): string {
  const dow = toDate(iso).getUTCDay();
  return addDays(iso, -((dow + 6) % 7));
}

/** The bucket a date belongs to, as the same text the SQL bucket expression returns. */
export function bucketOf(iso: string, g: Granularity): string {
  if (g === "day") return iso;
  if (g === "week") return weekStart(iso);
  if (g === "month") return iso.slice(0, 7);
  return iso.slice(0, 4);
}

/** Every bucket key from `from` to `to`, in order, with the dates each covers (clipped to the range). */
export function bucketsBetween(from: string, to: string, g: Granularity): Array<{ key: string; from: string; to: string }> {
  const out: Array<{ key: string; from: string; to: string }> = [];
  let cursor = from;
  while (cursor <= to) {
    const key = bucketOf(cursor, g);
    let end: string;
    if (g === "day") end = cursor;
    else if (g === "week") end = addDays(weekStart(cursor), 6);
    else if (g === "month") end = monthEnd(cursor);
    else end = `${cursor.slice(0, 4)}-12-31`;
    const clipped = end > to ? to : end;
    out.push({ key, from: cursor, to: clipped });
    cursor = addDays(clipped, 1);
  }
  return out;
}

/** SQL expression (as text) that buckets a date column the same way as bucketOf(). */
export function bucketSql(column: string, g: Granularity | "all"): string {
  switch (g) {
    case "all":
      return `'all'`;
    case "day":
      return `${column}::text`;
    case "week":
      return `to_char(date_trunc('week', ${column}), 'YYYY-MM-DD')`;
    case "month":
      return `to_char(${column}, 'YYYY-MM')`;
    case "year":
      return `to_char(${column}, 'YYYY')`;
  }
}
