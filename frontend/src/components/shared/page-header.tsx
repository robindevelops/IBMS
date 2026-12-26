import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

export interface Crumb {
  label: string;
  href?: string;
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
  meta,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  breadcrumbs?: Crumb[];
  actions?: ReactNode;
  /** Small badges/status shown next to the title */
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-4 flex flex-col gap-3 sm:mb-6 sm:gap-4 lg:flex-row lg:items-end lg:justify-between", className)}>
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label={tr("Breadcrumb")} className="no-print mb-2 flex flex-wrap items-center gap-1 text-xs font-medium text-muted-foreground">
            {breadcrumbs.map((c, i) => (
              <span key={`${c.label}-${i}`} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="size-3 opacity-50 rtl:rotate-180" />}
                {c.href ? (
                  <Link href={c.href} className="rounded transition-colors hover:text-primary">
                    {tr(c.label)}
                  </Link>
                ) : (
                  <span className="text-foreground/70">{tr(c.label)}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <h1 className="text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-2xl md:text-[28px]">{title}</h1>
          {meta}
        </div>
        {description && <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-sm">{description}</p>}
      </div>
      {actions && <div className="no-print flex w-full flex-wrap items-center gap-2 lg:w-auto lg:justify-end">{actions}</div>}
    </div>
  );
}
