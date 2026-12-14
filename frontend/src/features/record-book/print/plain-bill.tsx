"use client";

import { forwardRef } from "react";
import { Noto_Nastaliq_Urdu } from "next/font/google";
import { rs } from "@/lib/api/money";
import type { Bill } from "@/lib/api/types";
import { formatDate, formatNumber } from "@/lib/domain/format";
import { displayPhone } from "../common";
import type { PaperSize } from "./paper-sizes";
import { SHOP_PROFILE as SHOP } from "./shop-profile";

const nastaliq = Noto_Nastaliq_Urdu({ subsets: ["arabic"], weight: ["400", "700"] });

function amt(value: string): string {
  const n = rs(value);
  return formatNumber(n, Number.isInteger(n) ? 0 : 2);
}
function plainNumber(value: string | null): string {
  if (value === null) return "";
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return formatNumber(n, Number.isInteger(n) ? 0 : 3).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

/** Space kept clear at the paper's edges, so printers that can't print to the edge don't cut text. */
export function paperMarginMm(p: PaperSize): number {
  if (p.kind === "roll") return p.widthMm <= 60 ? 2 : 3;
  return p.widthMm <= 110 ? 6 : 10;
}

/** Text size grows with the paper: 58 mm roll ≈ 7.5 pt, A4 ≈ 10.5 pt, A3 ≈ 12 pt. */
function baseFontPt(contentWidthMm: number): number {
  return Math.round(Math.min(12, Math.max(7.5, 6 + contentWidthMm / 42)) * 2) / 2;
}

interface Props {
  bill: Bill;
  paper: PaperSize;
}

/**
 * A plain bill that flows to fit any paper: shop name, customer, lines, totals.
 * Narrow paper (rolls, A6) gets a stacked receipt layout; wider paper gets a table.
 * Long bills continue onto the next sheet with the column headings repeated.
 */
export const PlainBill = forwardRef<HTMLDivElement, Props>(function PlainBill({ bill: b, paper }, ref) {
  const margin = paperMarginMm(paper);
  const contentW = paper.widthMm - margin * 2;
  const narrow = contentW < 100;
  const fs = baseFontPt(contentW);
  const extras = rs(b.discount) > 0 || rs(b.charges) > 0;
  const totals: { label: string; value: string; strong?: boolean }[] = [];
  if (extras) totals.push({ label: "Subtotal", value: amt(b.subtotal) });
  if (rs(b.discount) > 0) totals.push({ label: "Discount", value: `− ${amt(b.discount)}` });
  if (rs(b.charges) > 0) totals.push({ label: "Charges", value: amt(b.charges) });
  totals.push({ label: "Total", value: `Rs ${amt(b.total)}`, strong: true });
  if (b.status === "POSTED") {
    totals.push({ label: "Received", value: amt(b.paid) });
    totals.push({ label: "Remaining", value: amt(b.pending), strong: rs(b.pending) > 0 });
  }

  return (
    <div
      dir="ltr"
      ref={ref}
      className="plain-bill relative bg-white font-sans text-black shadow-md ring-1 ring-black/10 print:shadow-none print:ring-0"
      style={{
        width: `${paper.widthMm}mm`,
        minHeight: paper.heightMm ? `${paper.heightMm}mm` : undefined,
        padding: `${margin}mm`,
        fontSize: `${fs}pt`,
        lineHeight: 1.35,
      }}
    >
      {/* Shop */}
      <header className="text-center" style={{ paddingBottom: "0.6em", borderBottom: "1px solid #000", marginBottom: "0.6em" }}>
        <div dir="rtl" className={`${nastaliq.className} font-bold`} style={{ fontSize: "1.9em", lineHeight: 1.9 }}>
          {SHOP.nameUrduMain} {SHOP.nameUrduSub}
        </div>
        <div className="font-bold tracking-wide" style={{ fontSize: "1.05em" }}>{SHOP.nameEn} IRON &amp; HARDWARE STORE</div>
        <div className="flex flex-wrap justify-center" style={{ columnGap: "1.2em", fontSize: "0.9em" }}>
          {SHOP.phones.map((p) => (
            <span key={p.number}>{p.number}</span>
          ))}
        </div>
        <div dir="rtl" className={nastaliq.className} style={{ fontSize: "0.85em", lineHeight: 2 }}>
          {SHOP.address}
        </div>
      </header>

      {/* Bill facts */}
      <div className={narrow ? "space-y-0.5" : "flex flex-wrap justify-between gap-x-6 gap-y-0.5"} style={{ marginBottom: "0.6em" }}>
        <div>
          <span className="opacity-70">Bill </span>
          <b>{b.number}</b>
          {b.bookRef && <span className="opacity-70"> · book {b.bookRef}</span>}
        </div>
        <div><span className="opacity-70">Date </span>{formatDate(b.date)}</div>
        <div className="min-w-0 basis-full">
          <span className="opacity-70">Customer </span>
          <b dir="auto">{b.customerName}</b>
          {b.customerPhone && <span> · {displayPhone(b.customerPhone)}</span>}
        </div>
      </div>

      {/* Lines */}
      {narrow ? (
        <div style={{ borderTop: "1px dashed #000" }}>
          {b.lines.map((l) => (
            <div key={l.lineNo} style={{ padding: "0.3em 0", borderBottom: "1px dashed #999", breakInside: "avoid" }}>
              <div dir="auto" className="break-words font-medium">{l.lineNo}. {l.description}</div>
              <div className="flex justify-between gap-2">
                <span className="opacity-80">{l.qty !== null && l.rate !== null ? `${plainNumber(l.qty)}${l.unit ? ` ${l.unit}` : ""} × ${plainNumber(l.rate)}` : ""}</span>
                <span className="tabular-nums">{amt(l.amount)}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <table className="w-full border-collapse">
          <thead style={{ display: "table-header-group" }}>
            <tr style={{ borderTop: "1px solid #000", borderBottom: "1px solid #000" }}>
              {["#", "Item", "Qty", "Rate", "Amount"].map((h, i) => (
                <th key={h} className={i >= 2 ? "text-right" : "text-left"} style={{ padding: "0.3em 0.4em", fontWeight: 600, width: i === 0 ? "2em" : i === 1 ? undefined : i === 4 ? "7em" : "5.5em" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.lines.map((l) => (
              <tr key={l.lineNo} style={{ borderBottom: "1px solid #ccc", breakInside: "avoid" }}>
                <td style={{ padding: "0.3em 0.4em" }} className="align-top opacity-70">{l.lineNo}</td>
                <td style={{ padding: "0.3em 0.4em" }} dir="auto" className="break-words text-left align-top">{l.description}</td>
                <td style={{ padding: "0.3em 0.4em" }} className="whitespace-nowrap text-right align-top tabular-nums">{l.qty !== null ? `${plainNumber(l.qty)}${l.unit ? ` ${l.unit}` : ""}` : ""}</td>
                <td style={{ padding: "0.3em 0.4em" }} className="whitespace-nowrap text-right align-top tabular-nums">{plainNumber(l.rate)}</td>
                <td style={{ padding: "0.3em 0.4em" }} className="whitespace-nowrap text-right align-top tabular-nums">{amt(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Totals */}
      <div className={narrow ? "" : "ms-auto"} style={{ marginTop: "0.6em", width: narrow ? "100%" : "min(100%, 22em)", breakInside: "avoid" }}>
        {totals.map((t) => (
          <div key={t.label} className={`flex justify-between gap-3 ${t.strong ? "font-bold" : ""}`} style={{ padding: "0.1em 0", fontSize: t.strong ? "1.1em" : undefined, borderTop: t.label === "Total" ? "1px solid #000" : undefined }}>
            <span>{t.label}</span>
            <span className="tabular-nums">{t.value}</span>
          </div>
        ))}
      </div>

      {b.notes && <div dir="auto" className="break-words" style={{ marginTop: "0.6em", fontSize: "0.9em" }}><span className="opacity-70">Note: </span>{b.notes}</div>}
      <div className="text-center opacity-70" style={{ marginTop: "1em", fontSize: "0.85em" }}>Thank you · شکریہ</div>

      {b.status === "CANCELLED" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[24deg] border-4 border-red-600/70 px-3 font-extrabold tracking-widest text-red-600/70" style={{ fontSize: "2.4em" }}>CANCELLED</span>
        </div>
      )}
    </div>
  );
});
