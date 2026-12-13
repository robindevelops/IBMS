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
      {/* Header */}
      <svg className="absolute inset-x-0 top-0" width={mm(L.widthMm)} height={mm(L.headerBottomMm)} viewBox={`0 0 ${L.widthMm} ${L.headerBottomMm}`} preserveAspectRatio="none">
        <rect width={L.widthMm} height={L.headerBottomMm} fill="#ffffff" />
        <path d={`M0 0 H${L.widthMm} V9 C110 8 60 13 0 22 Z`} fill="#2b2b33" />
        <path d={`M0 22 C60 13 110 8 ${L.widthMm} 9 V14 C110 13 60 19 0 28 Z`} fill="#1f8fd6" />
        {/* I-beam */}
        <g transform="translate(120 20)" fill="#4b4b55">
          <rect x="0" y="0" width="20" height="2.4" />
          <rect x="8.6" y="2.4" width="2.8" height="12" />
          <rect x="0" y="14.4" width="20" height="2.4" />
        </g>
      </svg>
      <div className="absolute flex flex-col items-center text-[#d9d9de]" style={{ left: mm(9), top: mm(4) }}>
        <span className="text-[7pt] leading-none">❦</span>
        <span className="border-y border-current px-1 font-sans text-[10pt] font-extrabold tracking-[0.12em]">{SHOP.nameEn}</span>
        <span className="text-[7pt] leading-none">❦</span>
      </div>
      <div dir="rtl" className="absolute flex items-center gap-2" style={{ right: mm(32), top: mm(15) }}>
        <span className="text-[28pt] font-bold leading-[1.5] text-[#1f8fd6]">{SHOP.nameUrduMain}</span>
        <span className="w-[32mm] text-center text-[10pt] font-bold leading-[1.9] text-[#1b1b22]">{SHOP.nameUrduSub}</span>
      </div>
      {/* Phones */}
      <div dir="rtl" className="absolute inset-x-0 flex justify-center gap-[6mm] text-[#1b1b22]" style={{ top: mm(L.phonesYMm - 4) }}>
        {SHOP.phones.map((p) => (
          <span key={p.number} className="flex items-baseline gap-1">
            <span className="text-[8pt]">{p.name}</span>
            <span dir="ltr" className="font-sans text-[10pt] font-bold">{p.number}</span>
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
