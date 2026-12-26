"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

export function FilterDropdown({
  label,
  value,
  options,
  onChange,
  className,
  allLabel,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  className?: string;
  allLabel?: string;
}) {
  const active = value && value !== "__all";
  return (
    <Select value={value || "__all"} onValueChange={onChange}>
      <SelectTrigger size="sm" className={cn("h-9 min-w-0 flex-1 sm:h-8 sm:flex-none sm:min-w-[140px]", active && "border-primary/40 bg-primary/[0.04] text-primary", className)} aria-label={tr(label)}>
        <span className="text-muted-foreground">{tr(label)}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{tr(allLabel ?? "All")}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {tr(o.label)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
