"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CircleSlash, Info, Lightbulb, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { Money } from "@/components/shared/money";
import { Delta } from "@/components/shared/stat-card";
import { rs } from "@/lib/api/money";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";
import type { DataGap, Insight, Kpi } from "./types";

/** "12.5%" or "—" */
export const pct = (v: number | null | undefined, digits = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v.toFixed(digits)}%`);

/**
 * One headline figure: the value, the previous period's value, and whether the change is
 * good or bad (for some figures, like expenses or money owed to us, going up is bad).
 */
export function KpiCard({
  label,
  kpi,
  icon: Icon,
  goodWhenUp = true,
  hint,
  count = false,
  featured = false,
  tone,
}: {
  label: string;
  kpi: Kpi | { current: number; previous: number; change: number | null };
  icon?: LucideIcon;
  goodWhenUp?: boolean | null;
  hint?: ReactNode;
  count?: boolean;
  featured?: boolean;
  tone?: "danger" | "success";
}) {
  const cur = typeof kpi.current === "number" ? kpi.current : rs(kpi.current);
  const prev = typeof kpi.previous === "number" ? kpi.previous : rs(kpi.previous);
  const change = kpi.change;
  const direction = change === null ? null : change > 0.05 ? "up" : change < -0.05 ? "down" : "flat";
  const verdict = goodWhenUp === null || direction === null || direction === "flat" ? null : (direction === "up") === goodWhenUp ? "Improving" : "Declining";
  return (
    <div className={cn("flex h-full min-w-0 flex-col rounded-2xl border border-border/80 bg-muted/70 p-1", featured && "border-foreground/20")}>
      <div className="@container relative flex-1 rounded-xl border border-border/70 bg-card p-3 shadow-xs sm:p-4">
        <div className="flex items-start justify-between gap-3">
          <span className="label-mono pt-0.5 leading-tight">{tr(label)}</span>
          {Icon && (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-muted/60 text-muted-foreground">
              <Icon className="size-4" />
            </span>
          )}
        </div>
        <div className={cn("num mt-2 font-semibold leading-tight", featured ? "text-[min(28px,12cqi)]" : "text-[min(24px,12cqi)]", tone === "danger" && "text-destructive", tone === "success" && "text-[oklch(0.45_0.12_150)] dark:text-[oklch(0.8_0.13_150)]")}>
          {count ? cur.toLocaleString("en-US") : <Money value={cur} decimals={0} className="text-inherit" />}
        </div>
      </div>
      <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2 pb-1 text-xs text-muted-foreground">
        {change !== null && goodWhenUp !== null ? (
          <Delta value={change} goodWhenUp={goodWhenUp} />
        ) : change !== null ? (
          <span className="num inline-flex h-5 items-center gap-0.5 rounded-full bg-muted px-1.5 text-[11px] font-semibold text-foreground/70">
            {change >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
            {pct(Math.abs(change))}
          </span>
        ) : (
          <span className="text-[11px]">{tr("No earlier figure")}</span>
        )}
        <span className="num">
          {tr("was")} {count ? prev.toLocaleString("en-US") : <Money value={prev} decimals={0} />}
        </span>
        {verdict && <span className={cn("font-medium", verdict === "Improving" ? "text-[oklch(0.45_0.12_154)] dark:text-[oklch(0.8_0.13_150)]" : "text-destructive")}>{tr(verdict)}</span>}
        {hint && <span className="w-full leading-snug">{hint}</span>}
      </div>
    </div>
  );
}

/** A figure the record book can't give yet, with the reason in plain words. */
export function UnavailableCard({ label, reason }: { label: string; reason: string }) {
  return (
    <div className="flex h-full flex-col rounded-2xl border border-dashed border-border bg-muted/40 p-1">
      <div className="flex-1 rounded-xl border border-dashed border-border/80 bg-card/60 p-4">
        <div className="flex items-start justify-between gap-3">
          <span className="label-mono pt-0.5 leading-tight">{tr(label)}</span>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-muted/60 text-muted-foreground">
            <CircleSlash className="size-4" />
          </span>
        </div>
        <div className="mt-2 text-lg font-semibold text-muted-foreground">{tr("Not available")}</div>
      </div>
      <p className="px-3 pt-2 pb-1 text-xs leading-snug text-muted-foreground">{tr(reason)}</p>
    </div>
  );
}

const TONE: Record<Insight["tone"], { icon: LucideIcon; className: string }> = {
  good: { icon: TrendingUp, className: "border-success/25 bg-success/[0.06] [&_svg]:text-[oklch(0.5_0.13_154)]" },
  bad: { icon: TrendingDown, className: "border-destructive/25 bg-destructive/[0.05] [&_svg]:text-destructive" },
  warning: { icon: AlertTriangle, className: "border-warning/35 bg-warning/[0.08] [&_svg]:text-warning" },
  neutral: { icon: Lightbulb, className: "border-border bg-muted/40 [&_svg]:text-muted-foreground" },
};

export function InsightList({ insights }: { insights: Insight[] }) {
  return (
    <ul className="space-y-2">
      {insights.map((i) => {
        const t = TONE[i.tone];
        return (
          <li key={i.id} className={cn("flex gap-3 rounded-xl border px-3.5 py-3", t.className)}>
            <t.icon className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-medium leading-snug">{tr(i.title)}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{tr(i.detail)}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function DataGapList({ gaps }: { gaps: DataGap[] }) {
  return (
    <ul className="divide-y divide-border/70">
      {gaps.map((g) => (
        <li key={g.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <div className="text-sm font-medium">{tr(g.title)}</div>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{tr(g.detail)}</p>
            {g.affects.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {g.affects.map((a) => (
                  <span key={a} className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[11px] text-foreground/70">
                    {tr(a)}
                  </span>
                ))}
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Small change figure for tables: ↑ 12.5% in green/red by meaning, or — */
export function Change({ value, goodWhenUp = true }: { value: number | null; goodWhenUp?: boolean | null }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  if (Math.abs(value) < 0.05) return <span className="num inline-flex items-center gap-0.5 text-muted-foreground"><Minus className="size-3" />0%</span>;
  const up = value > 0;
  const good = goodWhenUp === null ? null : up === goodWhenUp;
  return (
    <span className={cn("num inline-flex items-center gap-0.5 whitespace-nowrap font-medium", good === null ? "text-foreground/70" : good ? "text-[oklch(0.45_0.12_154)] dark:text-[oklch(0.8_0.13_150)]" : "text-destructive")}>
      {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
      {Math.abs(value) >= 1000 ? ">999%" : pct(Math.abs(value))}
    </span>
  );
}

/** A bar showing a share of a whole, for tables. */
export function ShareBar({ value, className }: { value: number | null; className?: string }) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-foreground/70" style={{ width: `${v}%` }} />
      </div>
      <span className="num w-12 text-end text-xs text-muted-foreground">{pct(value)}</span>
    </div>
  );
}

/** Definition of a term, shown under tables so a figure is never ambiguous. */
export function Definitions({ items, className }: { items: Array<[string, string]>; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-1 gap-x-6 gap-y-3 text-xs text-muted-foreground sm:grid-cols-2 lg:grid-cols-3", className)}>
      {items.map(([term, text]) => (
        <div key={term}>
          <dt className="font-medium text-foreground">{tr(term)}</dt>
          <dd className="mt-0.5 leading-relaxed">{tr(text)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Label / amount row used in statements (P&L, cash summary). */
export function StatementRow({
  label,
  value,
  note,
  level = 0,
  strong = false,
  unavailable,
  negative = false,
  className,
}: {
  label: string;
  value?: number;
  note?: string;
  level?: 0 | 1;
  strong?: boolean;
  unavailable?: string;
  negative?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-baseline gap-3 py-2.5", strong && "border-t border-border font-semibold", level === 1 && "ps-5 text-sm", className)}>
      <div className="min-w-0 flex-1">
        <div className={cn(level === 1 && "text-muted-foreground")}>{tr(label)}</div>
        {note && <div className="mt-0.5 text-xs font-normal leading-snug text-muted-foreground">{tr(note)}</div>}
      </div>
      <div className="shrink-0 text-end">
        {unavailable ? (
          <span className="rounded-full border border-dashed border-border px-2 py-0.5 text-xs font-medium text-muted-foreground" title={tr(unavailable)}>
            {tr("Not recorded")}
          </span>
        ) : (
          <span className={cn(negative && "text-muted-foreground")}>
            {negative && value ? "− " : ""}
            <Money value={negative ? Math.abs(value ?? 0) : (value ?? 0)} decimals={0} className={cn(!negative && (value ?? 0) < 0 && "text-destructive")} />
          </span>
        )}
      </div>
    </div>
  );
}
