"use client";

import { useMemo, useState } from "react";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { InfoNote } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Input } from "@/components/ui/input";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { UNIT_LABELS, formatDate } from "@/lib/domain/format";
import { sum } from "@/lib/domain/money";
import { stockByProduct, stockValue } from "@/lib/domain/stock";
import type { Product } from "@/types/domain";

interface Row {
  product: Product;
  category: string;
  rootId: string;
  qty: number;
  weightKg: number;
  value: number;
}

export function ValuationView() {
  const { state, derived } = useData();
  const [asOf, setAsOf] = useState(DEMO_TODAY);
  const levels = useMemo(() => stockByProduct(derived.movements, asOf), [derived.movements, asOf]);

  const rows = useMemo<Row[]>(
    () =>
      state.products
        .filter((p) => p.kind === "STOCK")
        .map((p) => {
          const l = levels.get(p.id) ?? { qty: 0, weightKg: 0 };
          const cat = derived.categoryById.get(p.categoryId);
          return { product: p, category: cat?.name ?? "—", rootId: cat?.parentId ?? cat?.id ?? "", qty: l.qty, weightKg: l.weightKg, value: stockValue(p, l.qty) };
        })
        .filter((r) => r.qty !== 0),
    [state.products, levels, derived.categoryById],
  );

  const total = sum(rows, (r) => r.value);
  const sheetWeight = sum(rows.filter((r) => r.product.tracksWeight), (r) => r.weightKg);

  const columns: Column<Row>[] = [
    { id: "product", header: "Product", cell: (r) => <div><div className="font-medium">{r.product.name}</div><div className="text-xs text-muted-foreground">{r.product.sku}</div></div>, sortValue: (r) => r.product.name },
    { id: "category", header: "Category", cell: (r) => <span className="text-xs">{r.category}</span>, sortValue: (r) => r.category, hideBelow: "md" },
    { id: "qty", header: "Quantity", cell: (r) => <Qty value={r.qty} unit={UNIT_LABELS[r.product.stockUnit]} />, sortValue: (r) => r.qty, align: "right" },
    { id: "weight", header: "Weight (kg)", cell: (r) => (r.product.tracksWeight ? <Qty value={r.weightKg} /> : "—"), sortValue: (r) => r.weightKg, align: "right", hideBelow: "lg" },
    { id: "cost", header: "Avg. cost", cell: (r) => <Money value={r.product.avgCost} />, sortValue: (r) => r.product.avgCost, align: "right", hideBelow: "sm" },
    { id: "value", header: "Value", cell: (r) => <Money value={r.value} className="font-medium" />, sortValue: (r) => r.value, align: "right" },
    { id: "share", header: "% of total", cell: (r) => <span className="num text-xs text-muted-foreground">{total ? ((r.value / total) * 100).toFixed(1) : "0.0"}%</span>, sortValue: (r) => r.value, align: "right", hideBelow: "md" },
  ];

  const filters: FilterDef<Row>[] = [
    { id: "category", label: "Category", options: state.categories.filter((c) => !c.parentId && c.id !== "cat-services").map((c) => ({ value: c.id, label: c.name })), predicate: (r, v) => r.rootId === v },
  ];

  return (
    <>
      <PageHeader
        title="Stock Valuation"
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Stock Valuation" }]}
        description={`Quantity on hand × moving-average cost, as of ${formatDate(asOf)}.`}
        actions={
          <Field label="As of" htmlFor="val-asof" className="flex items-center gap-2 space-y-0">
            <Input id="val-asof" type="date" value={asOf} max={DEMO_TODAY} onChange={(e) => setAsOf(e.target.value || DEMO_TODAY)} className="h-8 w-40" />
          </Field>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Total inventory value" emphasis="primary" value={<Money value={total} decimals={0} />} />
        <StatCard label="Items with stock" value={rows.length} />
        <StatCard label="Weight of weighed items" value={<Qty value={sheetWeight} unit="kg" />} hint="Sheets, plates and sections" />
      </div>
      {asOf !== DEMO_TODAY && <InfoNote tone="warning" className="mb-4">Quantities are as of {formatDate(asOf)}; values use today&apos;s average cost. A historical cost snapshot will come from the backend&apos;s stock ledger.</InfoNote>}
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.product.id}
        searchText={(r) => `${r.product.name} ${r.product.sku} ${r.category}`}
        filters={filters}
        defaultSort={{ id: "value", desc: true }}
        exportFileName="stock-valuation"
        pageSize={25}
        footer={(visible) => ({ product: <span className="text-xs">{visible.length} items</span>, value: <Money value={sum(visible, (r) => r.value)} className="font-semibold" /> })}
      />
    </>
  );
}
