"use client";

import { forwardRef, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Money } from "@/components/shared/money";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { UNIT_LABELS, formatQty } from "@/lib/domain/format";
import { stockStatus } from "@/lib/domain/stock";
import { cn } from "@/lib/utils";
import type { Product } from "@/types/domain";

/** "GP Sheet 22g 4×8 ft" should match a typed "22g 4x8": normalize × to x and ignore case. */
function normalize(s: string) {
  return s.toLowerCase().replace(/×/g, "x").replace(/"/g, "").replace(/\s+/g, " ");
}

export function searchProducts(products: readonly Product[], query: string, limit = 12): Product[] {
  const tokens = normalize(query).trim().split(" ").filter(Boolean);
  if (!tokens.length) return [];
  const results: Array<{ p: Product; score: number }> = [];
  for (const p of products) {
    if (!p.isActive || p.kind !== "STOCK") continue;
    const hay = normalize(`${p.sku} ${p.name} ${p.barcode} ${p.material}`);
    if (!tokens.every((t) => hay.includes(t))) continue;
    // Exact barcode / SKU scans rank first (USB scanners type the code + Enter).
    const q = normalize(query).trim();
    const score = p.barcode === query.trim() || normalize(p.sku) === q ? 0 : normalize(p.name).startsWith(tokens[0]) ? 1 : 2;
    results.push({ p, score });
  }
  return results.sort((a, b) => a.score - b.score || a.p.name.localeCompare(b.p.name)).slice(0, limit).map((r) => r.p);
}

/**
 * ProductSelector: keyboard-first product search for billing and purchasing.
 * Type → ↑/↓ → Enter adds the product. Works with a USB barcode scanner.
 */
export const ProductSelector = forwardRef<
  HTMLInputElement,
  { onSelect: (product: Product) => void; placeholder?: string; showCost?: boolean; className?: string; id?: string }
>(function ProductSelector({ onSelect, placeholder = "Search product by name, size, SKU or scan barcode…", showCost = false, className, id }, ref) {
  const { state, derived } = useData();
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [focused, setFocused] = useState(false);
  const results = useMemo(() => searchProducts(state.products, query), [state.products, query]);
  const open = focused && query.trim().length > 0;

  const choose = (p: Product) => {
    onSelect(p);
    setQuery("");
    setHighlight(0);
  };

  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={ref}
        id={id}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setHighlight(0);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight((h) => Math.min(h + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const p = results[highlight];
            if (p) choose(p);
          } else if (e.key === "Escape") {
            setQuery("");
          }
        }}
        role="combobox"
        aria-expanded={open}
        aria-controls="product-search-results"
        aria-autocomplete="list"
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-input bg-background ps-9 pe-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {open && (
        <ul id="product-search-results" role="listbox" className="absolute z-30 mt-1 max-h-[360px] w-full overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
          {results.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted-foreground">No matching product. Check spelling, size (e.g. 4x8) or SKU.</li>}
          {results.map((p, i) => {
            const qty = derived.stock.get(p.id)?.qty ?? 0;
            const status = stockStatus(p, qty);
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={i === highlight}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(p);
                }}
                onMouseEnter={() => setHighlight(i)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-sm", i === highlight && "bg-accent")}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {p.sku}
                    {p.weightKgPerUnit && p.tracksWeight ? ` · ~${formatQty(p.weightKgPerUnit, 1)} kg/${UNIT_LABELS[p.stockUnit].toLowerCase()}` : ""}
                    {showCost ? ` · avg cost ${Math.round(p.avgCost).toLocaleString("en-US")}` : ""}
                  </div>
                </div>
                <div className="text-end">
                  <div className="num text-sm">
                    <Money value={p.sellingPrice} decimals={0} />
                    <span className="text-xs text-muted-foreground">/{p.priceBasis === "KG" ? "kg" : UNIT_LABELS[p.stockUnit].toLowerCase()}</span>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
                    <span className="num">
                      {formatQty(qty)} {UNIT_LABELS[p.stockUnit]}
                    </span>
                    {status !== "OK" && <StatusBadge status={status} />}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});
