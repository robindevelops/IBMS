"use client";

import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";
import { PERIOD_LABELS, PERIOD_PRESETS, rangeLabel, resolvePeriod, type Period } from "./period";

export function PeriodPicker({ value, onChange, today, className }: { value: Period; onChange: (p: Period) => void; today: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(value.range.from);
  const [to, setTo] = useState(value.range.to);
  const invalid = !from || !to || from > to;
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
        <Button variant="outline" className={cn("h-9 min-w-0 max-w-full justify-start gap-2 bg-background font-normal", className)}>
          <CalendarDays className="size-4 text-muted-foreground" />
          <span className="truncate">
            <span className="font-medium">{tr(PERIOD_LABELS[value.preset])}</span>
            <span className="num text-muted-foreground"> · {tr(rangeLabel(value.range))}</span>
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(340px,calc(100vw-1rem))] p-0">
        <div className="grid grid-cols-2 gap-1 border-b p-2">
          {PERIOD_PRESETS.map((p) => (
            <Button
              key={p}
              variant={value.preset === p ? "secondary" : "ghost"}
              size="sm"
              className="justify-start"
              onClick={() => {
                onChange({ preset: p, range: resolvePeriod(p, today) });
                setOpen(false);
              }}
            >
              {tr(PERIOD_LABELS[p])}
            </Button>
          ))}
        </div>
        <div className="space-y-2 p-3">
          <div className="text-xs font-medium text-muted-foreground">{tr("Custom range")}</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="fr-from" className="text-xs">{tr("From")}</Label>
              <Input id="fr-from" type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="fr-to" className="text-xs">{tr("To")}</Label>
              <Input id="fr-to" type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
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
        </div>
      </PopoverContent>
    </Popover>
  );
}
