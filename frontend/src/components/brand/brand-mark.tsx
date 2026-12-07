import { cn } from "@/lib/utils";

/**
 * Placeholder Ittehad mark: an I-beam profile (the shape of a steel section),
 * to be replaced by the real Ittehad logo when it is provided.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="6" className="fill-brand-accent" />
      <path d="M8 7h16v4h-5.5v10H24v4H8v-4h5.5V11H8z" className="fill-sidebar" />
    </svg>
  );
}

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark className="size-8 shrink-0" />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-semibold tracking-tight text-sidebar-accent-foreground">Ittehad</div>
          <div className="truncate text-[11px] text-sidebar-foreground/70">Business Management System</div>
        </div>
      )}
    </div>
  );
}
