import type { ISODate } from "@/types/domain";

/**
 * The fixed "business date" the demo data is built around.
 *
 * Mock data must be deterministic (identical on server and client render), so the demo
 * never reads the real clock for business data. Date filters like "Today" are relative
 * to this date. When the backend is connected, the server provides the business date.
 */
export const DEMO_TODAY: ISODate = "2026-12-07";

const DAY_MS = 86_400_000;

function toUTC(date: ISODate): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): ISODate {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUTC(toUTC(date) + days * DAY_MS);
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return Math.round((toUTC(to) - toUTC(from)) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(date: ISODate): number {
  return new Date(toUTC(date)).getUTCDay();
}

export function startOfMonth(date: ISODate): ISODate {
  return `${date.slice(0, 7)}-01`;
}

export function endOfMonth(date: ISODate): ISODate {
  const [y, m] = date.split("-").map(Number);
  return fromUTC(Date.UTC(y, m, 0));
}

export function addMonths(date: ISODate, months: number): ISODate {
  const [y, m] = date.split("-").map(Number);
  return fromUTC(Date.UTC(y, m - 1 + months, 1));
}

/** "2026-12" */
export function monthKey(date: ISODate): string {
  return date.slice(0, 7);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}

export function isWithin(date: ISODate, range: DateRange): boolean {
  return date >= range.from && date <= range.to;
}

export interface DateRange {
  from: ISODate;
  to: ISODate;
}

export type DatePreset =
  | "today"
  | "yesterday"
  | "this_week"
  | "this_month"
  | "last_month"
  | "this_year"
  | "fiscal_year"
  | "all"
  | "custom";

export const DATE_PRESET_LABELS: Record<DatePreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This week",
  this_month: "This month",
  last_month: "Previous month",
  this_year: "This year",
  fiscal_year: "This fiscal year",
  all: "All time",
  custom: "Custom range",
};

/** Resolve a preset to a concrete range relative to `today`. Weeks start on Monday. */
export function resolvePreset(preset: Exclude<DatePreset, "custom">, today: ISODate = DEMO_TODAY): DateRange {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = addDays(today, -1);
      return { from: y, to: y };
    }
    case "this_week": {
      const dow = dayOfWeek(today);
      const offset = dow === 0 ? 6 : dow - 1;
      return { from: addDays(today, -offset), to: today };
    }
    case "this_month":
      return { from: startOfMonth(today), to: today };
    case "last_month": {
      const first = addMonths(today, -1);
      return { from: first, to: endOfMonth(first) };
    }
    case "this_year":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "fiscal_year": {
      // Pakistan's fiscal year runs 1 July – 30 June.
      const year = Number(today.slice(0, 4));
      const month = Number(today.slice(5, 7));
      const startYear = month >= 7 ? year : year - 1;
      return { from: `${startYear}-07-01`, to: today };
    }
    case "all":
      return { from: "2000-01-01", to: today };
  }
}

/** The same-length period immediately before `range`, for comparisons. */
export function previousPeriod(range: DateRange): DateRange {
  const length = daysBetween(range.from, range.to) + 1;
  return { from: addDays(range.from, -length), to: addDays(range.from, -1) };
}
