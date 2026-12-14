import Link from "next/link";
import type { ReactNode } from "react";
import { CircleAlert, Inbox, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-12 text-center", className)}>
      <span className="mb-1 flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground ring-1 ring-border ring-inset">
        <Icon className="size-5" />
      </span>
      <div className="text-sm font-medium">{tr(title)}</div>
      {description && <div className="max-w-sm text-sm text-muted-foreground">{description}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function LoadingState({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-3", className)} aria-busy="true" aria-label={tr("Loading")}>
      <div className="flex gap-3">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="ms-auto h-8 w-28" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="space-y-2 rounded-2xl border bg-card p-5">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-6" />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", description, onRetry }: { title?: string; description?: ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-6 py-10 text-center">
      <CircleAlert className="size-6 text-destructive" />
      <div className="text-sm font-medium">{tr(title)}</div>
      {description && <div className="max-w-md text-sm text-muted-foreground">{description}</div>}
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
          {tr("Try again")}
        </Button>
      )}
    </div>
  );
}

/** Shown when a detail page's id doesn't match any record. */
export function RecordNotFound({ entity, backHref, backLabel }: { entity: string; backHref: string; backLabel: string }) {
  return (
    <EmptyState
      icon={CircleAlert}
      title={tr(`${entity} not found`)}
      description={tr(`This ${entity.toLowerCase()} doesn't exist in the demo data. Records created in this session disappear when the page is reloaded.`)}
      action={
        <Button asChild variant="outline" size="sm">
          <Link href={backHref}>{tr(backLabel)}</Link>
        </Button>
      }
      className="rounded-2xl border border-border/70 bg-card shadow-sm"
    />
  );
}
