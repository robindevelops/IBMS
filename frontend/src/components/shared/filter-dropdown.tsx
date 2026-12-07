"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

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
      <SelectTrigger size="sm" className={cn("min-w-[140px]", active && "border-primary/40 bg-primary/[0.04] text-primary", className)} aria-label={label}>
        <span className="text-muted-foreground">{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{allLabel ?? "All"}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
