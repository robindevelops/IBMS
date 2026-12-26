"use client";

import { Search, X } from "lucide-react";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

export const SearchInput = forwardRef<
  HTMLInputElement,
  { value: string; onChange: (value: string) => void; placeholder?: string; className?: string; autoFocus?: boolean; onKeyDown?: React.KeyboardEventHandler<HTMLInputElement> }
>(function SearchInput({ value, onChange, placeholder = "Search…", className, autoFocus, onKeyDown }, ref) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={ref}
        type="search"
        value={value}
        autoFocus={autoFocus}
        onKeyDown={onKeyDown}
        onChange={(e) => onChange(e.target.value)}
        placeholder={tr(placeholder)}
        aria-label={tr(placeholder)}
        className="h-9 w-full rounded-lg border border-input bg-card ps-8 pe-8 text-sm shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground hover:border-[color-mix(in_oklch,var(--input),var(--foreground)_12%)] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-8 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label={tr("Clear search")}>
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
});
