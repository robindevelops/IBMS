"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DATE_PRESET_LABELS, DEMO_TODAY, resolvePreset, type DatePreset, type DateRange } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

export interface DateFilterValue {
  preset: DatePreset;
  range: DateRange;
}

export function makeDateFilter(preset: Exclude<DatePreset, "custom">, today: string = DEMO_TODAY): DateFilterValue {
  return { preset, range: resolvePreset(preset, today) };
}

/** Hook: date filter state initialised from a preset. */
export function useDateFilter(initial: Exclude<DatePreset, "custom"> = "this_month", today: string = DEMO_TODAY) {
  return useState<DateFilterValue>(() => makeDateFilter(initial, today));
}

const PRESETS: Array<Exclude<DatePreset, "custom">> = ["today", "yesterday", "this_week", "this_month", "last_month", "this_year", "fiscal_year", "all"];

/** `today` defaults to the demo business date; live record screens pass the real date. */
export function DateRangePicker({ value, onChange, className, presets = PRESETS, today = DEMO_TODAY }: { value: DateFilterValue; onChange: (v: DateFilterValue) => void; className?: string; presets?: Array<Exclude<DatePreset, "custom">>; today?: string }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(value.range.from);
  const [to, setTo] = useState(value.range.to);
  const invalid = !from || !to || from > to;

  const label =
    value.preset === "custom"
      ? `${formatDate(value.range.from)} – ${formatDate(value.range.to)}`
      : value.preset === "all"
        ? DATE_PRESET_LABELS.all
        : `${DATE_PRESET_LABELS[value.preset]} · ${value.range.from === value.range.to ? formatDate(value.range.from) : `${formatDate(value.range.from)} – ${formatDate(value.range.to)}`}`;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setFrom(value.range.from);
          setTo(value.range.to);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn("h-9 min-w-0 max-w-full shrink justify-start gap-2 bg-background font-normal sm:h-8", className)}>
          <CalendarDays className="size-4 text-muted-foreground" />
          <span className="num truncate">{tr(label)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(340px,calc(100vw-1rem))] p-0">
        <div className="grid grid-cols-2 gap-1 border-b p-2">
          {presets.map((p) => (
            <Button
              key={p}
              variant={value.preset === p ? "secondary" : "ghost"}
              size="sm"
              className="justify-start"
              onClick={() => {
                onChange(makeDateFilter(p, today));
                setOpen(false);
              }}
            >
              {tr(DATE_PRESET_LABELS[p])}
            </Button>
          ))}
        </div>
        <div className="space-y-2 p-3">
          <div className="text-xs font-medium text-muted-foreground">{tr("Custom range")}</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="drp-from" className="text-xs">
                {tr("From")}
              </Label>
              <Input id="drp-from" type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="drp-to" className="text-xs">
                {tr("To")}
              </Label>
              <Input id="drp-to" type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          {invalid && <p className="text-xs text-destructive">{tr("“From” must be on or before “To”.")}</p>}
          <Button
            size="sm"
            className="w-full"
            disabled={invalid}
            onClick={() => {
              onChange({ preset: "custom", range: { from, to } });
              setOpen(false);
            }}
          >
            {tr("Apply range")}
          </Button>
          {today === DEMO_TODAY && <p className="text-[11px] text-muted-foreground">{tr("Demo business date:")} {tr(formatDate(DEMO_TODAY))}</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
