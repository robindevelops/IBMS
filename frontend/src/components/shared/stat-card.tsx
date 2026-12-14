import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

type Emphasis = "primary" | "success" | "warning" | "danger";

/** Icon chip colours: the tone groups related figures without heavy borders. */
const ICON_TONE: Record<Emphasis | "neutral", string> = {
  primary: "bg-[oklch(0.95_0.035_290)] text-primary dark:bg-[oklch(0.3_0.06_290)]",
  success: "bg-[oklch(0.95_0.045_150)] text-[oklch(0.5_0.13_150)] dark:bg-[oklch(0.3_0.06_150)] dark:text-[oklch(0.8_0.13_150)]",
  warning: "bg-[oklch(0.96_0.04_65)] text-[oklch(0.62_0.16_55)] dark:bg-[oklch(0.31_0.06_65)] dark:text-[oklch(0.84_0.12_65)]",
  danger: "bg-[oklch(0.95_0.03_25)] text-destructive dark:bg-[oklch(0.3_0.07_25)]",
  neutral: "bg-[oklch(0.95_0.04_205)] text-[oklch(0.52_0.1_210)] dark:bg-[oklch(0.3_0.05_205)] dark:text-[oklch(0.82_0.09_205)]",
};

/** Light, tinted look for the one headline figure on a page: colour follows its meaning. */
const FEATURED_TONE: Record<Emphasis | "neutral", { card: string; icon: string; value: string }> = {
  primary: { card: "border-[oklch(0.88_0.05_290)] from-[oklch(0.965_0.03_290)] to-card before:bg-primary dark:border-[oklch(0.4_0.07_290)] dark:from-[oklch(0.27_0.07_290)]", icon: "bg-card text-primary ring-1 ring-[oklch(0.88_0.05_290)] dark:bg-[oklch(0.23_0.02_290)] dark:ring-[oklch(0.4_0.07_290)]", value: "text-[oklch(0.4_0.17_285)] dark:text-[oklch(0.82_0.1_285)]" },
  neutral: { card: "border-[oklch(0.88_0.05_290)] from-[oklch(0.965_0.03_290)] to-card before:bg-primary dark:border-[oklch(0.4_0.07_290)] dark:from-[oklch(0.27_0.07_290)]", icon: "bg-card text-primary ring-1 ring-[oklch(0.88_0.05_290)] dark:bg-[oklch(0.23_0.02_290)] dark:ring-[oklch(0.4_0.07_290)]", value: "text-[oklch(0.4_0.17_285)] dark:text-[oklch(0.82_0.1_285)]" },
  success: { card: "border-[oklch(0.88_0.06_150)] from-[oklch(0.97_0.035_150)] to-card before:bg-success dark:border-[oklch(0.4_0.06_150)] dark:from-[oklch(0.27_0.06_150)]", icon: "bg-card text-[oklch(0.5_0.13_150)] dark:text-[oklch(0.8_0.13_150)] ring-1 ring-[oklch(0.88_0.06_150)] dark:bg-[oklch(0.23_0.02_150)] dark:ring-[oklch(0.4_0.06_150)]", value: "text-[oklch(0.42_0.12_150)] dark:text-[oklch(0.8_0.13_150)]" },
  warning: { card: "border-[oklch(0.9_0.07_70)] from-[oklch(0.975_0.035_75)] to-card before:bg-warning dark:border-[oklch(0.4_0.06_70)] dark:from-[oklch(0.27_0.06_70)]", icon: "bg-card text-[oklch(0.6_0.15_55)] dark:text-[oklch(0.84_0.12_65)] ring-1 ring-[oklch(0.9_0.07_70)] dark:bg-[oklch(0.23_0.02_70)] dark:ring-[oklch(0.4_0.06_70)]", value: "text-[oklch(0.5_0.13_55)] dark:text-[oklch(0.84_0.12_65)]" },
  danger: { card: "border-[oklch(0.88_0.06_25)] from-[oklch(0.97_0.025_25)] to-card before:bg-destructive dark:border-[oklch(0.4_0.07_25)] dark:from-[oklch(0.27_0.07_25)]", icon: "bg-card text-destructive ring-1 ring-[oklch(0.88_0.06_25)] dark:bg-[oklch(0.23_0.02_25)] dark:ring-[oklch(0.4_0.07_25)]", value: "text-[oklch(0.5_0.19_28)] dark:text-[oklch(0.78_0.13_25)]" },
};

const DOT_TONE: Record<Emphasis, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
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
  const tone = FEATURED_TONE[emphasis ?? "primary"];
  const body = (
    <div
      className={cn(
        "group/stat relative flex h-full flex-col rounded-2xl border border-border/70 bg-card p-4 shadow-sm transition-[box-shadow,border-color,transform] duration-200 sm:p-5",
        featured && cn("overflow-hidden bg-linear-to-br before:absolute before:inset-y-0 before:start-0 before:w-1 before:content-['']", tone.card),
        href && "group-hover/statlink:-translate-y-0.5 group-hover/statlink:shadow-lg",
        href && "group-hover/statlink:border-[color-mix(in_oklch,var(--border),var(--primary)_22%)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className={cn("flex items-center gap-1.5 pt-0.5 text-[13px] font-medium leading-tight", featured ? "text-foreground/75" : "text-muted-foreground")}>
          {emphasis && !Icon && <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT_TONE[emphasis])} />}
          {tr(label)}
        </span>
        {Icon && (
          <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", featured ? tone.icon : ICON_TONE[emphasis ?? "neutral"])}>
            <Icon className="size-[18px]" />
          </span>
        )}
      </div>
      <div className={cn("num -mt-1 break-words text-[22px] font-semibold leading-tight tracking-tight sm:text-2xl md:text-[26px]", featured && cn("text-[26px] sm:text-[28px] md:text-[30px]", tone.value, "[&_*]:text-inherit"))}>{value}</div>
      {(hint || delta != null) && (
        <div className={cn("mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-3 text-xs", "text-muted-foreground")}>
          {delta != null && Number.isFinite(delta) && <Delta value={delta} goodWhenUp={deltaGoodWhenUp} />}
          {hint && <span className="min-w-0">{hint}</span>}
        </div>
      )}
      {href && (
        <ChevronRight
          aria-hidden="true"
          className={cn("absolute end-4 bottom-4 size-4 opacity-0 transition-all duration-200 group-hover/statlink:translate-x-0.5 group-hover/statlink:opacity-100 rtl:rotate-180", "text-muted-foreground")}
        />
      )}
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
