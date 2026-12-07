import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  delta,
  deltaGoodWhenUp = true,
  href,
  emphasis,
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
  /** Colored left edge to group related figures */
  emphasis?: "primary" | "success" | "warning" | "danger";
  className?: string;
}) {
  const body = (
    <div
      className={cn(
        "relative flex h-full flex-col gap-1.5 rounded-lg border bg-card p-4 shadow-xs transition-colors",
        href && "hover:border-primary/40 hover:bg-accent/30",
        emphasis && "before:absolute before:inset-y-3 before:start-0 before:w-[3px] before:rounded-e",
        emphasis === "primary" && "before:bg-primary",
        emphasis === "success" && "before:bg-success",
        emphasis === "warning" && "before:bg-warning",
        emphasis === "danger" && "before:bg-destructive",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
        {Icon && (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <Icon className="size-4" />
          </span>
        )}
      </div>
      <div className="num text-xl font-semibold tracking-tight md:text-[22px]">{value}</div>
      {(hint || delta != null) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          {delta != null && Number.isFinite(delta) && <Delta value={delta} goodWhenUp={deltaGoodWhenUp} />}
          {hint}
        </div>
      )}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
      {body}
    </Link>
  ) : (
    body
  );
}

export function Delta({ value, goodWhenUp = true }: { value: number; goodWhenUp?: boolean }) {
  const up = value >= 0;
  const good = up === goodWhenUp;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("num inline-flex items-center gap-0.5 font-medium", good ? "text-success" : "text-destructive")}>
      <Icon className="size-3.5" />
      {Math.abs(value).toFixed(1)}%
    </span>
  );
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}
