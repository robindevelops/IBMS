"use client";

import Link from "next/link";
import { useMemo } from "react";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { isWithin } from "@/lib/domain/dates";
import { UNIT_LABELS, formatDate, formatQty } from "@/lib/domain/format";
import type { MovementType, StockMovement } from "@/types/domain";
import { MOVEMENT_LABELS, movementHref } from "./movement-labels";

export function MovementsView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const rows = useMemo(() => derived.movements.filter((m) => isWithin(m.date, filter.range)), [derived.movements, filter.range]);

  const columns: Column<StockMovement>[] = [
    { id: "date", header: "Date", cell: (m) => formatDate(m.date), sortValue: (m) => m.date },
    {
      id: "product",
      header: "Product",
      cell: (m) => (
        <Link href={`/inventory/products/${m.productId}`} className="font-medium hover:text-primary hover:underline">
          {derived.productById.get(m.productId)?.name}
        </Link>
      ),
      sortValue: (m) => derived.productById.get(m.productId)?.name ?? "",
    },
    { id: "type", header: "Type", cell: (m) => <StatusBadge tone={m.qty >= 0 ? "success" : "info"} label={MOVEMENT_LABELS[m.type]} />, sortValue: (m) => m.type },
    {
      id: "doc",
      header: "Document",
      cell: (m) => {
        const href = movementHref(m);
        return href ? <Link href={href} className="num text-primary hover:underline">{m.sourceNumber}</Link> : <span className="num">{m.sourceNumber}</span>;
      },
      sortValue: (m) => m.sourceNumber,
    },
    { id: "wh", header: "Warehouse", cell: (m) => derived.warehouseById.get(m.warehouseId)?.name, sortValue: (m) => derived.warehouseById.get(m.warehouseId)?.name ?? "", hideBelow: "lg" },
    {
      id: "qty",
      header: "Qty",
      cell: (m) => (
        <span className={m.qty > 0 ? "num text-success" : "num"}>
          {m.qty > 0 ? "+" : ""}
          {formatQty(m.qty)} <span className="text-muted-foreground">{UNIT_LABELS[derived.productById.get(m.productId)?.stockUnit ?? "PCS"]}</span>
        </span>
      ),
      sortValue: (m) => m.qty,
      align: "right",
    },
    { id: "weight", header: "Weight (kg)", cell: (m) => (m.weightKg ? <span className="num">{formatQty(m.weightKg, 1)}</span> : "—"), sortValue: (m) => m.weightKg ?? 0, align: "right", hideBelow: "md" },
    { id: "value", header: "Value at cost", cell: (m) => <Money value={m.qty * m.unitCost} decimals={0} colorize />, sortValue: (m) => m.qty * m.unitCost, align: "right", hideBelow: "md" },
  ];

  const filters: FilterDef<StockMovement>[] = [
    { id: "type", label: "Type", options: (Object.keys(MOVEMENT_LABELS) as MovementType[]).filter((t) => t !== "MACHINE_USE").map((t) => ({ value: t, label: MOVEMENT_LABELS[t] })), predicate: (m, v) => m.type === v },
    { id: "direction", label: "Direction", options: [{ value: "in", label: "Stock in" }, { value: "out", label: "Stock out" }], predicate: (m, v) => (v === "in" ? m.qty > 0 : m.qty < 0) },
    { id: "wh", label: "Warehouse", options: state.warehouses.map((w) => ({ value: w.id, label: w.name })), predicate: (m, v) => m.warehouseId === v },
  ];

  return (
    <>
      <PageHeader
        title="Stock Movements"
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Stock Movements" }]}
        description="Every stock change, generated from documents (purchases, sales, returns, adjustments). Stock is never edited directly."
        actions={<DateRangePicker value={filter} onChange={setFilter} />}
      />
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(m) => m.id}
        searchText={(m) => `${derived.productById.get(m.productId)?.name ?? ""} ${derived.productById.get(m.productId)?.sku ?? ""} ${m.sourceNumber} ${m.note}`}
        searchPlaceholder="Search product, SKU or document…"
        filters={filters}
        defaultSort={{ id: "date", desc: true }}
        exportFileName="stock-movements"
        pageSize={25}
        dense
        emptyTitle="No stock movements in this period"
      />
    </>
  );
}
