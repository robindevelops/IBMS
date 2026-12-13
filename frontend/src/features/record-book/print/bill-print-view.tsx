"use client";

import Link from "next/link";
import { Noto_Nastaliq_Urdu } from "next/font/google";
import { useState } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { InfoNote } from "@/components/shared/misc";
import { PageHeader } from "@/components/shared/page-header";
import { rs } from "@/lib/api/money";
import { useApi } from "@/lib/api/use-api";
import type { Bill } from "@/lib/api/types";
import { formatDate, formatNumber } from "@/lib/domain/format";
import { Loaded, NotFound, displayPhone, isRecordId } from "../common";
import { BILL_PAGE_LAYOUT as L, SHOP_PROFILE as SHOP } from "./shop-profile";

const nastaliq = Noto_Nastaliq_Urdu({ subsets: ["arabic"], weight: ["400", "700"] });

/** Amount on paper: "52,000" or "1,250.50". */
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

type Row =
  | { kind: "customer"; name: string; phone: string | null }
  | { kind: "item"; no: number; description: string; detail: string; amount: string }
  | { kind: "total"; label: string; amount: string; strong?: boolean };

function billRows(b: Bill): Row[] {
  const rows: Row[] = [{ kind: "customer", name: b.customerName, phone: b.customerPhone }];
  for (const l of b.lines) {
    const detail = l.qty !== null && l.rate !== null ? `${plainNumber(l.qty)}${l.unit ? ` ${l.unit}` : ""} × ${plainNumber(l.rate)}` : "";
    rows.push({ kind: "item", no: l.lineNo, description: l.description, detail, amount: amt(l.amount) });
  }
  const hasExtras = rs(b.discount) > 0 || rs(b.charges) > 0;
  if (hasExtras) rows.push({ kind: "total", label: "Subtotal", amount: amt(b.subtotal) });
  if (rs(b.discount) > 0) rows.push({ kind: "total", label: "Discount", amount: `− ${amt(b.discount)}` });
  if (rs(b.charges) > 0) rows.push({ kind: "total", label: "Charges", amount: amt(b.charges) });
  rows.push({ kind: "total", label: "Total", amount: `Rs ${amt(b.total)}`, strong: true });
  if (b.status === "POSTED") {
    rows.push({ kind: "total", label: "Received", amount: amt(b.paid) });
    rows.push({ kind: "total", label: "Remaining", amount: amt(b.pending), strong: rs(b.pending) > 0 });
  }
  return rows;
}

function paginate(rows: Row[]): Row[][] {
  const pages: Row[][] = [];
  for (let i = 0; i < rows.length; i += L.ruleCount) pages.push(rows.slice(i, i + L.ruleCount));
  return pages;
}

const mm = (n: number) => `${n}mm`;

/** The pre-printed part of the page: header, phone line, date/reference labels, ruled lines, footer. */
function PaperDesign() {
  return (
    <div aria-hidden className={nastaliq.className}>
      {/* Header, drawn after the owner's photo of a real bill page (13 Dec 2026) */}
      <svg className="absolute inset-x-0 top-0" width={mm(L.widthMm)} height={mm(L.headerBottomMm)} viewBox={`0 0 ${L.widthMm} ${L.headerBottomMm}`}>
        <defs>
          <linearGradient id="beam-face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6d6d72" />
            <stop offset="1" stopColor="#3c3c41" />
          </linearGradient>
          <linearGradient id="beam-top" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#9a9aa0" />
            <stop offset="1" stopColor="#5a5a60" />
          </linearGradient>
        </defs>
        <rect width={L.widthMm} height={L.headerBottomMm} fill="#ffffff" />
        {/* Dark top, then a blue band that is wide at the left and thin at the top right */}
        <path d={`M0 0 H${L.widthMm} V6 C100 9 45 20 0 31 Z`} fill="#232326" />
        <path d={`M0 31 C45 20 100 9 ${L.widthMm} 6 V8.6 C100 13 45 28 0 40 Z`} fill="#1d8fd2" />
        {/* Steel sections on the right: an I-beam and an angle, seen at an angle */}
        <g transform="translate(103 9)">
          <path d="M3 9 L20 2 L26 3 L9 10 Z" fill="url(#beam-top)" />
          <path d="M3 9 L9 10 L9 11.6 L3 10.6 Z" fill="#46464b" />
          <path d="M9 10 L26 3 L26 4.6 L9 11.6 Z" fill="url(#beam-face)" />
          <path d="M5.4 10.9 L6.8 11.1 L6.8 17 L5.4 16.8 Z" fill="#3a3a3f" />
          <path d="M6.8 11.1 L23.6 4.2 L23.6 10.2 L6.8 17 Z" fill="url(#beam-face)" opacity="0.9" />
          <path d="M3 16.6 L9 17.4 L26 10.4 L20 9.6 Z" fill="url(#beam-top)" />
          <path d="M3 16.6 L9 17.4 L9 19 L3 18.2 Z" fill="#46464b" />
          <path d="M9 17.4 L26 10.4 L26 12 L9 19 Z" fill="url(#beam-face)" />
          {/* angle iron */}
          <path d="M6 22 L20 16.5 L20 27 L6 32.5 Z" fill="url(#beam-face)" />
          <path d="M6 32.5 L20 27 L25 28.5 L11 34 Z" fill="url(#beam-top)" />
          <path d="M6 22 L7.6 22.4 L7.6 32.4 L6 32.5 Z" fill="#2f2f33" />
        </g>
        {/* Emblem: scroll ornaments above and below "ITTEHAD" between two rules */}
        <g transform="translate(26 0)" fill="none" stroke="#d8cfb4" strokeWidth="0.45" strokeLinecap="round">
          {[8.2, 20.2].map((y, i) => (
            <g key={y} transform={`translate(0 ${y}) scale(1 ${i ? -1 : 1})`}>
              <path d="M0 1.6 C-0.9 0.2 -2.4 0.2 -2.6 1.1 C-2.8 2 -1.7 2.4 -1.2 1.8" />
              <path d="M0 1.6 C0.9 0.2 2.4 0.2 2.6 1.1 C2.8 2 1.7 2.4 1.2 1.8" />
              <path d="M0 2.4 L0 -0.4" />
              <circle cx="0" cy="-0.9" r="0.45" fill="#d8cfb4" stroke="none" />
            </g>
          ))}
          <path d="M-12.5 11.2 H12.5 M-12.5 17.2 H12.5" strokeWidth="0.35" />
          <path d="M-13.5 11.2 l-0.8 0 M13.5 11.2 l0.8 0 M-13.5 17.2 l-0.8 0 M13.5 17.2 l0.8 0" strokeWidth="0.35" />
        </g>
        <text x="26" y="16.15" textAnchor="middle" fontFamily="'Rockwell', 'Georgia', serif" fontWeight="900" fontSize="4.6" letterSpacing="0.35" fill="#efe6cc" stroke="#efe6cc" strokeWidth="0.12">
          {SHOP.nameEn}
        </text>
      </svg>
      {/* Big shop name: blue letters with a dark outline */}
      <div
        dir="rtl"
        className="absolute text-[50pt] font-bold leading-none text-[#1d8fd2]"
        style={{ right: mm(45), top: mm(6.5), WebkitTextStroke: "2.4pt #141418", paintOrder: "stroke fill", filter: "drop-shadow(0 0 0.6pt #ffffff)" }}
      >
        {SHOP.nameUrduMain}
      </div>
      {/* "Iron and hardware store" on two lines, black with a white edge over the band */}
      <div
        dir="rtl"
        className="absolute flex flex-col items-center text-[15pt] font-bold leading-[1.3] text-[#141418]"
        style={{ right: mm(80), top: mm(10.5), WebkitTextStroke: "1.4pt #ffffff", paintOrder: "stroke fill" }}
      >
        {SHOP.nameUrduSubLines.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      {/* Phones */}
      <div dir="rtl" className="absolute inset-x-0 flex justify-center gap-[6mm] text-[#1b1b22]" style={{ top: mm(L.phonesYMm - 4) }}>
        {SHOP.phones.map((p) => (
          <span key={p.number} className="flex items-baseline gap-1">
            <span className="text-[8.5pt] font-bold">{p.name}</span>
            <span dir="ltr" className="font-sans text-[11pt] font-extrabold tracking-tight">{p.number}</span>
          </span>
        ))}
      </div>
      {/* Date and reference lines */}
      <div className="absolute flex items-end" style={{ left: mm(L.marginXMm + 6), top: mm(L.dateLineYMm - 5), width: mm(48) }}>
        <span className="flex-1 border-b border-[#555]" />
        <span className="ms-1 text-[8.5pt] text-[#1f8fd6]">تاریخ</span>
      </div>
      <div className="absolute flex items-end" style={{ right: mm(L.marginXMm), top: mm(L.dateLineYMm - 5), width: mm(56) }}>
        <span className="flex-1 border-b border-[#555]" />
        <span className="ms-1 text-[8.5pt] text-[#1b1b22]">حوالہ نمبر</span>
      </div>
      {/* Ruled lines */}
      {Array.from({ length: L.ruleCount }, (_, i) => (
        <div key={i} className="absolute border-b border-dotted border-[#8a8aa0]" style={{ left: mm(L.marginXMm - 4), right: mm(L.marginXMm - 4), top: mm(L.firstRuleYMm + i * L.ruleGapMm) }} />
      ))}
      {/* Footer */}
      <div dir="rtl" className="absolute inset-x-0 flex flex-col items-center justify-center bg-[#2b2b33] text-white" style={{ top: mm(L.footerTopMm), height: mm(L.addressBandTopMm - L.footerTopMm) }}>
        {SHOP.footerLines.map((t) => (
          <span key={t} className="text-[8pt] leading-[2]">{t}</span>
        ))}
      </div>
      <div dir="rtl" className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-[#1f8fd6] text-white" style={{ top: mm(L.addressBandTopMm) }}>
        <span className="text-[13pt] font-bold leading-[2]">{SHOP.address}</span>
      </div>
    </div>
  );
}

/** One row of handwriting-equivalent text, sitting just above ruled line `index`. */
function RowText({ row, index }: { row: Row; index: number }) {
  const baseline = L.firstRuleYMm + index * L.ruleGapMm;
  const box = { left: mm(L.marginXMm), right: mm(L.marginXMm), top: mm(baseline - 5.2), height: mm(5) };
  if (row.kind === "customer") {
    return (
      <div className="absolute flex items-end justify-between gap-2 text-[10pt]" style={box}>
        <span className="truncate"><span className="text-[8pt] text-[#555]">Customer: </span><span dir="auto" className="font-semibold">{row.name}</span></span>
        {row.phone && <span className="shrink-0 text-[9pt]">{displayPhone(row.phone)}</span>}
      </div>
    );
  }
  if (row.kind === "item") {
    return (
      <div className="absolute flex items-end gap-2 text-[9.5pt]" style={box}>
        <span className="w-[5mm] shrink-0 text-[8pt] text-[#555]">{row.no}.</span>
        <span dir="auto" className="min-w-0 flex-1 truncate text-left">{row.description}</span>
        {row.detail && <span className="shrink-0 text-[8.5pt] text-[#333]">{row.detail}</span>}
        <span className="w-[24mm] shrink-0 text-right tabular-nums">{row.amount}</span>
      </div>
    );
  }
  return (
    <div className={`absolute flex items-end justify-end gap-3 ${row.strong ? "text-[10.5pt] font-bold" : "text-[9.5pt]"}`} style={box}>
      <span>{row.label}</span>
      <span className="w-[30mm] text-right tabular-nums">{row.amount}</span>
    </div>
  );
}

function BillSheet({ bill, rows, page, pages, showDesign }: { bill: Bill; rows: Row[]; page: number; pages: number; showDesign: boolean }) {
  return (
    <div
      className="bill-sheet relative overflow-hidden bg-white font-sans text-[#111] shadow-md ring-1 ring-black/10 print:shadow-none print:ring-0"
      style={{ width: mm(L.widthMm), height: mm(L.heightMm) }}
    >
      {showDesign && <PaperDesign />}
      {/* Filled-in text */}
      <div className="absolute text-[10pt]" style={{ left: mm(L.marginXMm + 6), top: mm(L.dateLineYMm - 5.6), width: mm(36) }}>
        {formatDate(bill.date)}
      </div>
      <div className="absolute text-[10pt]" style={{ right: mm(L.marginXMm + 17), top: mm(L.dateLineYMm - 5.6), width: mm(38) }}>
        {bill.bookRef ?? bill.number}
        {pages > 1 && <span className="ms-2 text-[8pt] text-[#555]">page {page}/{pages}</span>}
      </div>
      {rows.map((r, i) => (
        <RowText key={i} row={r} index={i} />
      ))}
      {bill.status === "CANCELLED" && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[24deg] rounded border-4 border-red-600/70 px-4 text-[30pt] font-extrabold tracking-widest text-red-600/70">CANCELLED</span>
        </div>
      )}
    </div>
  );
}

/** The bill on the shop's paper design, for an on-screen preview (not printed from here). */
export function BillPaper({ bill }: { bill: Bill }) {
  const pages = paginate(billRows(bill));
  return (
    <div className="flex flex-col items-center gap-4">
      {pages.map((rows, i) => (
        <BillSheet key={i} bill={bill} rows={rows} page={i + 1} pages={pages.length} showDesign />
      ))}
    </div>
  );
}

export function BillPrintView({ id }: { id: string }) {
  const valid = isRecordId(id);
  const state = useApi<{ bill: Bill }>(valid ? `/bills/${id}` : null);
  const [showDesign, setShowDesign] = useState(true);
  if (!valid) return <NotFound entity="Bill" backHref="/bills" />;
  return (
    <Loaded state={state} entity="Bill" backHref="/bills">
      {({ bill: b }) => {
        const pages = paginate(billRows(b));
        return (
          <>
            <style>{`@media print { @page { size: ${L.widthMm}mm ${L.heightMm}mm; margin: 0; } .bill-sheet { break-after: page; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .bill-sheet:last-child { break-after: auto; } }`}</style>
            <div className="no-print">
              <PageHeader
                title={`Print bill ${b.number}`}
                breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: b.number, href: `/bills/${b.id}` }, { label: "Print" }]}
                description="Your shop's bill page, filled in from this bill."
                actions={
                  <>
                    <Button asChild variant="outline" size="sm" className="h-8"><Link href={`/bills/${b.id}`}><ArrowLeft /> Back to bill</Link></Button>
                    <Button size="sm" className="h-8" onClick={() => window.print()}><Printer /> Print</Button>
                  </>
                }
              />
              <InfoNote tone="warning" className="mb-3">
                <b>Preview layout, not yet measured.</b> The page size (A5 assumed) and the position of each line are estimated from your photo. On plain paper the whole design prints, so it looks like your bill. Don&apos;t print onto your real bill pages yet: send the measurements of a blank page first, and the text will be lined up exactly.
              </InfoNote>
              <div className="mb-4 flex items-center gap-2">
                <Switch id="show-design" checked={showDesign} onCheckedChange={setShowDesign} />
                <Label htmlFor="show-design" className="text-sm">
                  {showDesign ? "Full bill design (for plain paper)" : "Text only (for your printed bill pages, once measured)"}
                </Label>
              </div>
              {pages.length > 1 && (
                <InfoNote className="mb-3">This bill has more lines than fit on one page ({L.ruleCount} lines), so it prints on {pages.length} pages.</InfoNote>
              )}
            </div>
            <div className="overflow-x-auto pb-6">
              <div className="print-area flex w-max flex-col gap-6 print:gap-0">
                {pages.map((rows, i) => (
                  <BillSheet key={i} bill={b} rows={rows} page={i + 1} pages={pages.length} showDesign={showDesign} />
                ))}
              </div>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}
