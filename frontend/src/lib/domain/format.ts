import type { ISODate, PaymentMethod, UnitCode } from "@/types/domain";

export type NumberGrouping = "INTERNATIONAL" | "LAKH";

const formatters = new Map<string, Intl.NumberFormat>();

function getFormatter(grouping: NumberGrouping, decimals: number): Intl.NumberFormat {
  const key = `${grouping}-${decimals}`;
  let f = formatters.get(key);
  if (!f) {
    // en-IN gives lakh/crore grouping (1,25,000); en-US gives international (125,000).
    f = new Intl.NumberFormat(grouping === "LAKH" ? "en-IN" : "en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(key, f);
  }
  return f;
}

export function formatNumber(value: number, decimals = 0, grouping: NumberGrouping = "INTERNATIONAL"): string {
  return getFormatter(grouping, decimals).format(value);
}

/** "Rs 125,000.00" — negatives as "-Rs 1,200.00". */
export function formatMoney(
  value: number,
  opts: { decimals?: number; grouping?: NumberGrouping; symbol?: string } = {},
): string {
  const { decimals = 2, grouping = "INTERNATIONAL", symbol = "Rs" } = opts;
  const abs = getFormatter(grouping, decimals).format(Math.abs(value));
  return `${value < 0 ? "-" : ""}${symbol} ${abs}`;
}

/** Compact amounts for charts and cards: Rs 1.25M, Rs 850K. */
export function formatCompactMoney(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 10_000_000) return `${sign}Rs ${(abs / 10_000_000).toFixed(2)} Cr`;
  if (abs >= 100_000) return `${sign}Rs ${(abs / 100_000).toFixed(2)} Lac`;
  if (abs >= 1_000) return `${sign}Rs ${(abs / 1_000).toFixed(1)}K`;
  return `${sign}Rs ${abs.toFixed(0)}`;
}

export function formatQty(value: number, decimals = 2): string {
  const rounded = Math.round(value * 10 ** decimals) / 10 ** decimals;
  return Number.isInteger(rounded) ? formatNumber(rounded, 0) : formatNumber(rounded, decimals);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Business date "2026-12-07" → "07 Dec 2026" (no timezone conversion: it's a calendar day). */
export function formatDate(date: ISODate | null | undefined): string {
  if (!date) return "—";
  const [y, m, d] = date.split("-");
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** Moment a record was entered (ISO or Postgres timestamp) → shop time, e.g. "3:11 pm". Empty if missing. */
export function formatTime(timestamp: string | null | undefined): string {
  if (!timestamp) return "";
  const d = new Date(timestamp.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }).format(d).toLowerCase();
}

export const UNIT_LABELS: Record<UnitCode, string> = {
  SHEET: "Sheet",
  PCS: "Pcs",
  KG: "Kg",
  TON: "Ton",
  FT: "Ft",
  M: "Meter",
  SET: "Set",
  BUNDLE: "Bundle",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  RAAST: "Raast",
  JAZZCASH: "JazzCash",
  EASYPAISA: "Easypaisa",
};

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

/** Build a CSV string with proper quoting. */
export function toCSV(rows: Array<Array<string | number>>): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const s = String(cell ?? "");
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\n");
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
}

/**
 * Amount in words, as printed on Pakistani bills: lakh/crore system.
 * 125430.5 → "Rupees One Lakh Twenty Five Thousand Four Hundred Thirty and Fifty Paisa Only".
 */
export function amountInWords(value: number): string {
  const abs = Math.abs(value);
  let rupees = Math.floor(abs + 1e-9);
  const paisa = Math.round((abs - rupees) * 100);
  if (rupees === 0 && paisa === 0) return "Rupees Zero Only";
  const parts: string[] = [];
  const crore = Math.floor(rupees / 10_000_000);
  rupees %= 10_000_000;
  const lakh = Math.floor(rupees / 100_000);
  rupees %= 100_000;
  const thousand = Math.floor(rupees / 1000);
  rupees %= 1000;
  if (crore) parts.push(`${crore >= 1000 ? amountInWords(crore).replace(/^Rupees |\sOnly$/g, "") : belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rupees) parts.push(belowThousand(rupees));
  const words = parts.join(" ") || "Zero";
  return `${value < 0 ? "Minus " : ""}Rupees ${words}${paisa ? ` and ${belowHundred(paisa)} Paisa` : ""} Only`;
}

/** Short size/spec label for a product, e.g. "24g · 0.6 mm · 4×8 ft". */
export function productSpec(p: { gauge?: string; thicknessMm: number | null; widthFt: number | null; lengthFt: number | null }): string {
  const parts: string[] = [];
  if (p.gauge) parts.push(p.gauge);
  if (p.thicknessMm) parts.push(`${p.thicknessMm} mm`);
  if (p.widthFt && p.lengthFt) parts.push(`${p.widthFt}×${p.lengthFt} ft`);
  else if (p.lengthFt) parts.push(`${p.lengthFt} ft`);
  return parts.join(" · ");
}
