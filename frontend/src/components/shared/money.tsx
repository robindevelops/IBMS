"use client";

import { useData } from "@/lib/data/store";
import { formatMoney, formatNumber, formatQty } from "@/lib/domain/format";
import { cn } from "@/lib/utils";

/** CurrencyDisplay: formats PKR using the business currency settings. */
export function Money({
  value,
  decimals,
  className,
  colorize = false,
  hideZero = false,
}: {
  value: number;
  decimals?: number;
  className?: string;
  /** Red for negative values */
  colorize?: boolean;
  /** Render an em dash for zero */
  hideZero?: boolean;
}) {
  const { state } = useData();
  const { numberGrouping, currencySymbol, decimalPlaces } = state.settings;
  if (hideZero && value === 0) return <span className={cn("num text-muted-foreground", className)}>—</span>;
  return (
    <span className={cn("num whitespace-nowrap", colorize && value < 0 && "text-destructive", className)}>
      {formatMoney(value, { decimals: decimals ?? decimalPlaces, grouping: numberGrouping, symbol: currencySymbol })}
    </span>
  );
}

/** Plain number (no currency) using the grouping setting. */
export function Num({ value, decimals = 0, className }: { value: number; decimals?: number; className?: string }) {
  const { state } = useData();
  return <span className={cn("num", className)}>{formatNumber(value, decimals, state.settings.numberGrouping)}</span>;
}

/** Quantity with unit, e.g. "12 Sheet · 840.5 kg" */
export function Qty({ value, unit, weightKg, className }: { value: number; unit?: string; weightKg?: number | null; className?: string }) {
  return (
    <span className={cn("num whitespace-nowrap", className)}>
      {formatQty(value)}
      {unit ? <span className="text-muted-foreground"> {unit}</span> : null}
      {weightKg != null && weightKg !== 0 && <span className="text-muted-foreground"> · {formatQty(weightKg, 1)} kg</span>}
    </span>
  );
}
