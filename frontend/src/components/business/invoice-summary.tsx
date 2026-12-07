"use client";

import { Money } from "@/components/shared/money";
import type { InvoiceTotals } from "@/lib/domain/invoice";
import { cn } from "@/lib/utils";

/** InvoiceSummary: the totals block used on the billing screen, invoice detail and print. */
export function InvoiceSummary({
  totals,
  paid,
  previousBalance,
  className,
}: {
  totals: InvoiceTotals;
  /** Amount paid against this invoice */
  paid?: number;
  /** Customer balance before this invoice (shown on Pakistani-style bills) */
  previousBalance?: number | null;
  className?: string;
}) {
  const balance = paid != null ? Math.max(totals.grandTotal - paid, 0) : null;
  return (
    <dl className={cn("space-y-1.5 text-sm", className)}>
      <Row label="Subtotal" value={<Money value={totals.gross} />} />
      {totals.totalDiscount > 0 && <Row label="Discount" value={<Money value={-totals.totalDiscount} />} muted />}
      {totals.tax > 0 && <Row label="Tax" value={<Money value={totals.tax} />} muted />}
      {totals.charges > 0 && <Row label="Charges (loading/cutting/transport)" value={<Money value={totals.charges} />} muted />}
      <div className="my-2 border-t" />
      <Row label="Grand total" value={<Money value={totals.grandTotal} className="text-base font-semibold" />} strong />
      {paid != null && (
        <>
          <Row label="Amount received" value={<Money value={paid} />} />
          <Row label="Remaining balance" value={<Money value={balance ?? 0} className={cn("font-semibold", (balance ?? 0) > 0 && "text-destructive")} />} strong />
        </>
      )}
      {previousBalance != null && (
        <>
          <div className="my-2 border-t border-dashed" />
          <Row label="Previous balance" value={<Money value={previousBalance} />} muted />
          <Row label="New khata balance" value={<Money value={previousBalance + (balance ?? totals.grandTotal)} className="font-semibold" />} />
        </>
      )}
    </dl>
  );
}

function Row({ label, value, muted, strong }: { label: string; value: React.ReactNode; muted?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={cn(muted ? "text-muted-foreground" : "", strong && "font-medium")}>{label}</dt>
      <dd className="text-end">{value}</dd>
    </div>
  );
}
