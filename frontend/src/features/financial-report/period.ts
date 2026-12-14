import type { Range } from "./types";

/** The period choices offered everywhere in the Financial Report. */
export const PERIOD_PRESETS = ["today", "this_week", "this_month", "last_month", "this_quarter", "this_year", "last_year"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number] | "custom";

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  today: "Today",
  this_week: "This week",
  this_month: "This month",
  last_month: "Previous month",
  this_quarter: "This quarter",
  this_year: "This year",
  last_year: "Previous year",
  custom: "Custom range",
};

export interface Period {
  preset: PeriodPreset;
  range: Range;
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function shiftDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Resolves a preset against today's date (weeks start on Monday). */
export function resolvePeriod(preset: Exclude<PeriodPreset, "custom">, today: string): Range {
  const [y, m] = today.split("-").map(Number) as [number, number];
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "this_week": {
      const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
      return { from: shiftDays(today, -((dow + 6) % 7)), to: today };
    }
    case "this_month":
      return { from: iso(y, m, 1), to: today };
    case "last_month": {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return { from: iso(py, pm, 1), to: iso(py, pm, lastDay(py, pm)) };
    }
    case "this_quarter": {
      const qm = Math.floor((m - 1) / 3) * 3 + 1;
      return { from: iso(y, qm, 1), to: today };
    }
    case "this_year":
      return { from: iso(y, 1, 1), to: today };
    case "last_year":
      return { from: iso(y - 1, 1, 1), to: iso(y - 1, 12, 31) };
  }
}

/** Reads the period from the page address (?period=this_month or ?from=…&to=…). */
export function periodFromParams(params: URLSearchParams, today: string): Period {
  const from = params.get("from");
  const to = params.get("to");
  const valid = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (valid(from) && valid(to) && from <= to) {
    const preset = PERIOD_PRESETS.find((p) => {
      const r = resolvePeriod(p, today);
      return r.from === from && r.to === to;
    });
    return { preset: preset ?? "custom", range: { from, to } };
  }
  const p = params.get("period") as PeriodPreset | null;
  const preset = p && p !== "custom" && (PERIOD_PRESETS as readonly string[]).includes(p) ? (p as Exclude<PeriodPreset, "custom">) : "this_month";
  return { preset, range: resolvePeriod(preset, today) };
}

export const rangeQuery = (r: Range) => `from=${r.from}&to=${r.to}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12" → "Dec 26" (charts) or "December 2026" (long). */
export function monthName(key: string, long = false): string {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return long ? `${MONTHS_LONG[m - 1]} ${y}` : `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}

/** "1 Dec 2026" */
export function dayName(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function rangeLabel(r: Range): string {
  if (r.from === r.to) return dayName(r.from);
  const [fy, fm, fd] = r.from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = r.to.split("-").map(Number) as [number, number, number];
  if (fd === 1 && td === lastDay(ty, tm)) {
    if (fy === ty && fm === 1 && tm === 12) return String(fy);
    if (fy === ty && fm === tm) return monthName(r.from.slice(0, 7), true);
  }
  return `${dayName(r.from)} – ${dayName(r.to)}`;
}

/** Buckets from the cash-flow report: "2026-12-14" (day/week start), "2026-12", "2026". */
export function bucketLabel(key: string, g: "day" | "week" | "month" | "year"): string {
  if (g === "year") return key;
  if (g === "month") return monthName(key);
  if (g === "week") return `Week of ${dayName(key)}`;
  return dayName(key);
}
