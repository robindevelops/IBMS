"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Boxes, CircleAlert, PackageX, Plus, SlidersHorizontal, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DonutChart } from "@/components/charts/charts";
import { SectionCard } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { inventoryValue, lowStockProducts } from "@/lib/data/selectors";
import { UNIT_LABELS, formatDate } from "@/lib/domain/format";
import { round2 } from "@/lib/domain/money";
import { stockStatus, stockValue } from "@/lib/domain/stock";
import { MOVEMENT_LABELS } from "./movement-labels";

export function InventoryOverviewView() {
  const { state, derived } = useData();
  const stockProducts = state.products.filter((p) => p.kind === "STOCK");
  const total = useMemo(() => inventoryValue(state, derived), [state, derived]);
  const low = useMemo(() => lowStockProducts(state, derived), [state, derived]);
  const out = low.filter((r) => r.qty <= 0).length;
  const pending = state.adjustments.filter((a) => a.status === "PENDING_APPROVAL").length;

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of stockProducts) {
      const cat = derived.categoryById.get(p.categoryId);
      const root = cat?.parentId ? derived.categoryById.get(cat.parentId) : cat;
      const name = root?.name ?? "Other";
      map.set(name, (map.get(name) ?? 0) + stockValue(p, derived.stock.get(p.id)?.qty ?? 0));
    }
    return [...map.entries()].map(([name, value]) => ({ name, value: round2(value) })).sort((a, b) => b.value - a.value);
  }, [stockProducts, derived]);

  const byWarehouse = state.warehouses.map((w) => {
    let value = 0;
    let skus = 0;
    for (const p of stockProducts) {
      const q = derived.stockByWarehouse.get(`${p.id}|${w.id}`)?.qty ?? 0;
      if (q > 0) {
        skus++;
        value += stockValue(p, q);
      }
    }
    return { warehouse: w, value: round2(value), skus };
  });

  const recent = [...derived.movements].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Stock on hand, value at average cost and items needing attention."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/inventory/adjustments">
                <SlidersHorizontal /> Adjustments
              </Link>
            </Button>
            <Button asChild size="sm" className="h-8">
              <Link href="/inventory/products/new">
                <Plus /> Add product
              </Link>
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Inventory value" icon={Boxes} emphasis="primary" value={<Money value={total} decimals={0} />} hint="At moving-average cost" href="/inventory/valuation" />
        <StatCard label="Stock items" icon={Warehouse} value={stockProducts.length} hint={`${stockProducts.filter((p) => (derived.stock.get(p.id)?.qty ?? 0) > 0).length} with stock on hand`} href="/inventory/products" />
        <StatCard label="Low / out of stock" icon={PackageX} emphasis={low.length ? "warning" : undefined} value={low.length} hint={`${out} completely out of stock`} href="/inventory/low-stock" />
        <StatCard label="Adjustments awaiting approval" icon={CircleAlert} emphasis={pending ? "danger" : undefined} value={pending} hint="Stock changes only after approval" href="/inventory/adjustments" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard title="Value by category">
          <DonutChart data={byCategory} height={260} />
        </SectionCard>
        <SectionCard title="Needs reordering" className="xl:col-span-2" contentClassName="p-0" action={<Button asChild variant="ghost" size="sm"><Link href="/inventory/low-stock">All low stock <ArrowRight /></Link></Button>}>
          {low.length === 0 ? (
            <EmptyState title="Nothing below reorder level" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Product</TableHead>
                  <TableHead className="text-end">In stock</TableHead>
                  <TableHead className="text-end">Reorder level</TableHead>
                  <TableHead className="pe-4">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {low.slice(0, 7).map(({ product, qty }) => (
                  <TableRow key={product.id}>
                    <TableCell className="ps-4">
                      <Link href={`/inventory/products/${product.id}`} className="font-medium hover:text-primary hover:underline">{product.name}</Link>
                    </TableCell>
                    <TableCell className="text-end"><Qty value={qty} unit={UNIT_LABELS[product.stockUnit]} /></TableCell>
                    <TableCell className="num text-end text-muted-foreground">{product.minStock}</TableCell>
                    <TableCell className="pe-4"><StatusBadge status={stockStatus(product, qty)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard title="Warehouses" contentClassName="p-0" action={<Button asChild variant="ghost" size="sm"><Link href="/inventory/warehouses">Manage <ArrowRight /></Link></Button>}>
          <ul className="divide-y text-sm">
            {byWarehouse.map((w) => (
              <li key={w.warehouse.id} className="flex items-center justify-between px-4 py-2.5">
                <div>
                  <div className="font-medium">{w.warehouse.name}</div>
                  <div className="text-xs text-muted-foreground">{w.skus} items in stock</div>
                </div>
                <Money value={w.value} decimals={0} />
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard title="Latest stock movements" className="xl:col-span-2" contentClassName="p-0" action={<Button asChild variant="ghost" size="sm"><Link href="/inventory/movements">All movements <ArrowRight /></Link></Button>}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Date</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="pe-4 text-end">Qty</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recent.map((m) => {
                const p = derived.productById.get(m.productId);
                return (
                  <TableRow key={m.id}>
                    <TableCell className="ps-4 text-xs">{formatDate(m.date)}</TableCell>
                    <TableCell className="max-w-[280px] truncate">{p?.name}</TableCell>
                    <TableCell className="text-xs">{MOVEMENT_LABELS[m.type]} · <span className="num">{m.sourceNumber}</span></TableCell>
                    <TableCell className={m.qty > 0 ? "num pe-4 text-end text-success" : "num pe-4 text-end"}>
                      {m.qty > 0 ? "+" : ""}
                      {m.qty} {p ? UNIT_LABELS[p.stockUnit] : ""}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </SectionCard>
      </div>
    </>
  );
}
