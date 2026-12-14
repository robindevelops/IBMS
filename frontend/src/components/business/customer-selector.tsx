"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Money } from "@/components/shared/money";
import { useData } from "@/lib/data/store";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

/**
 * Party picker showing business name, person, phone and current balance, so staff can
 * tell two customers called "Ahmad" apart (risk R3 in the risk assessment).
 */
export function CustomerSelector({
  value,
  onChange,
  open: openProp,
  onOpenChange,
  className,
  includeWalkIn = true,
  id,
}: {
  value: string | null;
  onChange: (customerId: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  includeWalkIn?: boolean;
  id?: string;
}) {
  const { state, derived } = useData();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const selected = value ? derived.customerById.get(value) : undefined;
  const customers = state.customers.filter((c) => (includeWalkIn || !c.isWalkIn) && c.status !== "INACTIVE");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} variant="outline" role="combobox" aria-expanded={open} className={cn("h-9 w-full justify-between bg-background font-normal", className)}>
          <span className="flex min-w-0 items-center gap-2">
            <UserRound className="size-4 shrink-0 text-muted-foreground" />
            {selected ? (
              <span className="truncate">
                <span className="font-medium">{tr(selected.isWalkIn ? "Walk-in Customer" : selected.businessName)}</span>
                {!selected.isWalkIn && <span className="text-muted-foreground"> · {tr(selected.name)}</span>}
              </span>
            ) : (
              <span className="text-muted-foreground">{tr("Select customer…")}</span>
            )}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-[min(340px,calc(100vw-1rem))] p-0" align="start">
        <Command>
          <CommandInput placeholder={tr("Search name, business, phone or code…")} />
          <CommandList className="max-h-[320px]">
            <CommandEmpty>{tr("No customer found.")}</CommandEmpty>
            <CommandGroup>
              {customers.map((c) => {
                const balance = derived.receivables.byCustomer.get(c.id)?.balance ?? 0;
                return (
                  <CommandItem
                    key={c.id}
                    value={`${c.code} ${c.businessName} ${c.name} ${c.phone}`}
                    onSelect={() => {
                      onChange(c.id);
                      setOpen(false);
                    }}
                    className="items-start"
                  >
                    <Check className={cn("mt-0.5 size-4", value === c.id ? "opacity-100" : "opacity-0")} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{tr(c.isWalkIn ? "Walk-in Customer (cash sale)" : c.businessName)}</div>
                      {!c.isWalkIn && (
                        <div className="truncate text-xs text-muted-foreground">
                          {tr(c.name)} · {tr(c.phone)} · {tr(c.code)}
                        </div>
                      )}
                    </div>
                    {!c.isWalkIn && <Money value={balance} decimals={0} className={cn("text-xs", balance > 0 ? "text-destructive" : "text-muted-foreground")} />}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
