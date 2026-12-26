import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

type Emphasis = "primary" | "success" | "warning" | "danger";

/** Small dot beside the label when a figure carries a meaning (owed, paid, pending). */
const DOT_TONE: Record<Emphasis, string> = {
  primary: "bg-foreground",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
};

/** Figure colour: monochrome, except where the colour is the meaning. */
const VALUE_TONE: Record<Emphasis, string> = {
  primary: "",
  success: "text-[oklch(0.45_0.12_150)] dark:text-[oklch(0.8_0.13_150)]",
  warning: "text-[oklch(0.5_0.12_60)] dark:text-[oklch(0.84_0.12_70)]",
  danger: "text-destructive",
};

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  delta,
  deltaGoodWhenUp = true,
  href,
  emphasis,
  featured = false,
  className,
}: {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  hint?: ReactNode;
  /** Percentage change vs previous period */
  delta?: number | null;
  deltaGoodWhenUp?: boolean;
  href?: string;
  /** Tints the icon to group related figures */
  emphasis?: Emphasis;
  /** Tinted, accented card for the one figure that matters most on a page */
  featured?: boolean;
  className?: string;
}) {
  const footer = (hint || delta != null) && (
    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2 pb-1 text-xs text-muted-foreground">
      {delta != null && Number.isFinite(delta) && <Delta value={delta} goodWhenUp={deltaGoodWhenUp} />}
      {hint && <span className="min-w-0">{hint}</span>}
    </div>
  );
  const body = (
    // A white panel inside a light grey frame; the note sits in the frame below it.
    <div
      className={cn(
        "group/stat relative flex h-full min-w-0 flex-col rounded-2xl border border-border/80 bg-muted/70 p-1 transition-[box-shadow,border-color,transform] duration-200",
        href && "group-hover/statlink:-translate-y-0.5 group-hover/statlink:shadow-md group-hover/statlink:border-foreground/20",
        className,
      )}
    >
      <div className={cn("@container relative rounded-xl border border-border/70 bg-card p-3 shadow-xs sm:p-4", featured && "border-foreground/15 shadow-sm")}>
        <div className="flex items-start justify-between gap-3">
          <span className="label-mono flex items-center gap-1.5 pt-0.5 leading-tight">
            {emphasis && emphasis !== "primary" && <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", DOT_TONE[emphasis])} />}
            {tr(label)}
          </span>
          {Icon && (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-muted/60 text-muted-foreground">
              <Icon className="size-4" />
            </span>
          )}
        </div>
        <div
          className={cn(
            // The figure shrinks with a narrow card instead of spilling out of it (12% of the card ≈ 13 characters).
            "num mt-2 break-words font-semibold leading-tight",
            featured ? "text-[min(28px,12cqi)] md:text-[min(30px,12cqi)]" : "text-[min(24px,12cqi)] md:text-[min(26px,12cqi)]",
            emphasis && VALUE_TONE[emphasis] && cn(VALUE_TONE[emphasis], "[&_*]:text-inherit"),
          )}
        >
          {value}
        </div>
        {href && (
          <ChevronRight
            aria-hidden="true"
            className="absolute end-3 bottom-3 size-4 text-muted-foreground opacity-0 transition-all duration-200 group-hover/statlink:translate-x-0.5 group-hover/statlink:opacity-100 rtl:rotate-180"
          />
        )}
      </div>
      {footer}
    </div>
  );
  return href ? (
    <Link href={href} className="group/statlink block h-full rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Change vs the previous period, as a small pill. Extreme swings are capped so a tiny base doesn't print "3140%". */
export function Delta({ value, goodWhenUp = true, onDark = false }: { value: number; goodWhenUp?: boolean; onDark?: boolean }) {
  const up = value >= 0;
  const good = up === goodWhenUp;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const abs = Math.abs(value);
  return (
    <span
      title={tr(`${up ? "+" : "−"}${abs.toFixed(1)}% vs previous period`)}
      className={cn(
        "num inline-flex h-5 items-center gap-0.5 rounded-full ps-1 pe-1.5 text-[11px] font-semibold",
        onDark
          ? good
            ? "bg-white/10 text-[oklch(0.82_0.14_154)]"
            : "bg-white/10 text-[oklch(0.78_0.13_25)]"
          : good
            ? "bg-success/[0.1] text-[oklch(0.45_0.12_154)]"
            : "bg-destructive/[0.08] text-destructive",
      )}
    >
      <Icon className="size-3" />
      {tr(abs >= 1000 ? ">999%" : `${abs.toFixed(1)}%`)}
    </span>
  );
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Small uppercase heading that separates groups of KPI cards. */
export function StatGroupLabel({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center gap-3">
      <h2 className="eyebrow shrink-0">{children}</h2>
      <div className="h-px flex-1 bg-border" />
      {aside && <div className="shrink-0 text-xs text-muted-foreground">{aside}</div>}
    </div>
  );
}
