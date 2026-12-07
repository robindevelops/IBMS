"use client";

import { BrandMark } from "@/components/brand/brand-mark";
import { useData } from "@/lib/data/store";
import { calculateTotals, lineGross, lineNet, type PricedLine } from "@/lib/domain/invoice";
import { amountInWords, formatDate, formatMoney, formatNumber, formatQty, UNIT_LABELS } from "@/lib/domain/format";
import type { Customer, UnitCode } from "@/types/domain";
import { cn } from "@/lib/utils";

export interface DocumentLine extends PricedLine {
  description: string;
  sku?: string;
  unit: UnitCode;
}

/**
 * InvoiceDocument: the printable bill (A4). Used for the live preview on the
 * billing screen and for printing a posted invoice. Every copy is stamped as
 * demonstration data: no record in this phase is a real transaction.
 */
export function InvoiceDocument({
  title = "Sales Invoice",
  number,
  date,
  customer,
  customerName,
  salesperson,
  lines,
  invoiceDiscount,
  charges,
  paid,
  previousBalance,
  notes,
  status,
  className,
}: {
  title?: string;
  number: string;
  date: string;
  customer?: Customer;
  customerName: string;
  salesperson?: string;
  lines: DocumentLine[];
  invoiceDiscount: number;
  charges: number;
  paid: number;
  /** Customer balance before this invoice; null hides the khata block */
  previousBalance: number | null;
  notes?: string;
  status?: "DRAFT" | "POSTED" | "CANCELLED";
  className?: string;
}) {
  const { state } = useData();
  const s = state.settings;
  const totals = calculateTotals({ lines, invoiceDiscount, charges });
  const fmt = (v: number) => formatMoney(v, { decimals: 2, grouping: s.numberGrouping, symbol: "" }).trim();
  const balanceDue = Math.max(totals.grandTotal - paid, 0);

  return (
    <article className={cn("print-area relative bg-white p-8 text-[12px] leading-relaxed text-neutral-900", className)}>
      {status === "CANCELLED" && (
        <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rotate-[-24deg] border-4 border-red-600/40 px-6 py-2 text-5xl font-bold tracking-widest text-red-600/40">CANCELLED</span>
        </div>
      )}
      <div className="mb-4 border border-dashed border-amber-500 bg-amber-50 px-3 py-1.5 text-center text-[11px] font-medium text-amber-800">
        DEMONSTRATION DOCUMENT — fictional data, not a valid sales or tax invoice
      </div>

      <header className="flex items-start justify-between gap-6 border-b-2 border-neutral-800 pb-4">
        <div className="flex items-start gap-3">
          <BrandMark className="size-11 shrink-0" />
          <div>
            <h2 className="text-lg font-bold uppercase tracking-wide">{s.businessName}</h2>
            <p className="text-neutral-600">{s.tagline}</p>
            <p className="text-neutral-600">{s.address}, {s.city}</p>
            <p className="text-neutral-600">Ph: {s.phones}</p>
            {s.ntn && <p className="text-neutral-600">NTN: {s.ntn}{s.strn ? ` · STRN: ${s.strn}` : ""}</p>}
          </div>
        </div>
        <div className="text-end">
          <p className="text-base font-bold uppercase tracking-wider">{title}</p>
          <table className="mt-1 ms-auto text-[12px]">
            <tbody>
              <tr><td className="pe-3 text-neutral-500">Invoice #</td><td className="num font-semibold">{number}</td></tr>
              <tr><td className="pe-3 text-neutral-500">Date</td><td>{formatDate(date)}</td></tr>
              {salesperson && <tr><td className="pe-3 text-neutral-500">Salesperson</td><td>{salesperson}</td></tr>}
            </tbody>
          </table>
        </div>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Bill to</p>
          <p className="font-semibold">{customerName}</p>
          {customer && !customer.isWalkIn && (
            <>
              {customer.name !== customer.businessName && <p>{customer.name}</p>}
              <p className="text-neutral-600">{customer.address}{customer.city ? `, ${customer.city}` : ""}</p>
              <p className="text-neutral-600">{customer.phone}{customer.ntn ? ` · NTN ${customer.ntn}` : ""}</p>
              <p className="text-neutral-500">Account: {customer.code}</p>
            </>
          )}
        </div>
      </section>

      <table className="mt-4 w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-y border-neutral-800 bg-neutral-100 text-[11px] uppercase tracking-wide">
            <th className="px-2 py-1.5 text-start">#</th>
            <th className="px-2 py-1.5 text-start">Description</th>
            <th className="px-2 py-1.5 text-end">Qty</th>
            <th className="px-2 py-1.5 text-end">Weight (kg)</th>
            <th className="px-2 py-1.5 text-end">Rate</th>
            <th className="px-2 py-1.5 text-end">Disc.</th>
            <th className="px-2 py-1.5 text-end">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 && (
            <tr>
              <td colSpan={7} className="px-2 py-6 text-center text-neutral-400">No items added yet</td>
            </tr>
          )}
          {lines.map((l, i) => {
            const gross = lineGross(l);
            const discount = gross - lineNet(l);
            return (
              <tr key={i} className="border-b border-neutral-200 align-top">
                <td className="px-2 py-1.5 text-neutral-500">{i + 1}</td>
                <td className="px-2 py-1.5">
                  {l.description}
                  {l.sku && <span className="block text-[10px] text-neutral-500">{l.sku}</span>}
                </td>
                <td className="num px-2 py-1.5 text-end">{formatQty(l.qty)} {UNIT_LABELS[l.unit]}</td>
                <td className="num px-2 py-1.5 text-end">{l.weightKg ? formatQty(l.weightKg, 2) : "—"}</td>
                <td className="num px-2 py-1.5 text-end">
                  {fmt(l.unitPrice)}
                  <span className="block text-[10px] text-neutral-500">{l.priceBasis === "KG" ? "per kg" : `per ${UNIT_LABELS[l.unit].toLowerCase()}`}</span>
                </td>
                <td className="num px-2 py-1.5 text-end">{discount > 0 ? fmt(discount) : "—"}</td>
                <td className="num px-2 py-1.5 text-end font-medium">{fmt(lineNet(l))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section className="mt-4 grid grid-cols-[1fr_260px] gap-6">
        <div className="space-y-2">
          <p className="text-neutral-600">
            Items: {lines.length} · Total qty: {formatQty(totals.totalQty)}
            {totals.totalWeightKg > 0 && ` · Total weight: ${formatNumber(totals.totalWeightKg, 2)} kg`}
          </p>
          <p className="font-medium italic">{amountInWords(totals.grandTotal)}</p>
          {notes && <p className="text-neutral-600">Note: {notes}</p>}
        </div>
        <table className="w-full text-[12px]">
          <tbody>
            <SumRow label="Subtotal" value={fmt(totals.gross)} />
            {totals.lineDiscounts > 0 && <SumRow label="Line discounts" value={`-${fmt(totals.lineDiscounts)}`} />}
            {totals.invoiceDiscount > 0 && <SumRow label="Invoice discount" value={`-${fmt(totals.invoiceDiscount)}`} />}
            {totals.tax > 0 && <SumRow label="Sales tax" value={fmt(totals.tax)} />}
            {totals.charges > 0 && <SumRow label="Loading / cutting / transport" value={fmt(totals.charges)} />}
            <tr className="border-y-2 border-neutral-800 text-[13px] font-bold">
              <td className="py-1.5">Grand total (Rs)</td>
              <td className="num py-1.5 text-end">{fmt(totals.grandTotal)}</td>
            </tr>
            <SumRow label="Received" value={fmt(paid)} />
            <SumRow label="Balance on this bill" value={fmt(balanceDue)} strong />
            {previousBalance != null && s.showPreviousBalance && (
              <>
                <SumRow label="Previous balance" value={fmt(previousBalance)} muted />
                <SumRow label="Total khata balance" value={fmt(previousBalance + balanceDue)} strong />
              </>
            )}
          </tbody>
        </table>
      </section>

      <footer className="mt-10 grid grid-cols-2 gap-10 text-[11px] text-neutral-600">
        <div>
          {s.invoiceTerms && <p className="whitespace-pre-line">{s.invoiceTerms}</p>}
        </div>
        <div className="flex items-end justify-end gap-10">
          <div className="w-36 border-t border-neutral-500 pt-1 text-center">Customer signature</div>
          <div className="w-36 border-t border-neutral-500 pt-1 text-center">Authorised signature</div>
        </div>
      </footer>
      {s.invoiceFooter && <p className="mt-6 border-t pt-2 text-center text-[11px] text-neutral-500">{s.invoiceFooter}</p>}
    </article>
  );
}

function SumRow({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <tr className={cn(strong && "font-semibold", muted && "text-neutral-500")}>
      <td className="py-0.5">{label}</td>
      <td className="num py-0.5 text-end">{value}</td>
    </tr>
  );
}
