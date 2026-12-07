"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { ConfirmationDialog, InfoNote } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { lowStockProducts } from "@/lib/data/selectors";
import { DEMO_TODAY, addDays } from "@/lib/domain/dates";
import { UNIT_LABELS } from "@/lib/domain/format";
import { round2, sum } from "@/lib/domain/money";
import { stockStatus } from "@/lib/domain/stock";
import type { Product } from "@/types/domain";

interface Row {
  product: Product;
  qty: number;
  suggested: number;
  estCost: number;
  supplierName: string;
}

/** Suggested order brings stock back to twice the reorder level. */
function suggestedQty(p: Product, qty: number) {
  return Math.max(Math.ceil(p.minStock * 2 - Math.max(qty, 0)), 1);
}

export function LowStockView() {
  const { state, derived, actions } = useData();
  const rows = useMemo<Row[]>(
    () =>
      lowStockProducts(state, derived).map(({ product, qty }) => {
        const suggested = suggestedQty(product, qty);
        const unitCost = product.priceBasis === "KG" ? product.purchasePrice * (product.weightKgPerUnit ?? 0) : product.purchasePrice;
        return { product, qty, suggested, estCost: round2(suggested * unitCost), supplierName: product.supplierId ? (derived.supplierById.get(product.supplierId)?.businessName ?? "—") : "—" };
      }),
    [state, derived],
  );

  const withSupplier = rows.filter((r) => r.product.supplierId);
  const supplierCount = new Set(withSupplier.map((r) => r.product.supplierId)).size;

  const draftOrders = () => {
    const bySupplier = new Map<string, Row[]>();
    for (const r of withSupplier) bySupplier.set(r.product.supplierId!, [...(bySupplier.get(r.product.supplierId!) ?? []), r]);
    for (const [supplierId, list] of bySupplier) {
      actions.createPurchaseOrder({
        date: DEMO_TODAY,
        expectedDate: addDays(DEMO_TODAY, 7),
        supplierId,
        lines: list.map((r) => ({ productId: r.product.id, qty: r.suggested, unitPrice: r.product.purchasePrice })),
        status: "DRAFT",
        notes: "Drafted from the low-stock list",
      });
    }
    toast.success(`${bySupplier.size} draft purchase order${bySupplier.size === 1 ? "" : "s"} created (demo)`, { description: "Review quantities and rates on the Purchase Orders page before sending." });
  };

  const columns: Column<Row>[] = [
    { id: "product", header: "Product", cell: (r) => <Link href={`/inventory/products/${r.product.id}`} className="font-medium hover:text-primary hover:underline">{r.product.name}</Link>, sortValue: (r) => r.product.name },
    { id: "qty", header: "In stock", cell: (r) => <Qty value={r.qty} unit={UNIT_LABELS[r.product.stockUnit]} />, sortValue: (r) => r.qty, align: "right" },
    { id: "min", header: "Reorder level", cell: (r) => <span className="num text-muted-foreground">{r.product.minStock}</span>, sortValue: (r) => r.product.minStock, align: "right" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={stockStatus(r.product, r.qty)} />, sortValue: (r) => stockStatus(r.product, r.qty) },
    { id: "suggested", header: "Suggested order", cell: (r) => <Qty value={r.suggested} unit={UNIT_LABELS[r.product.stockUnit]} className="font-medium" />, sortValue: (r) => r.suggested, align: "right" },
    { id: "supplier", header: "Main supplier", cell: (r) => (r.product.supplierId ? <Link href={`/suppliers/${r.product.supplierId}`} className="hover:text-primary hover:underline">{r.supplierName}</Link> : "—"), sortValue: (r) => r.supplierName, hideBelow: "md" },
    { id: "cost", header: "Est. cost", cell: (r) => <Money value={r.estCost} decimals={0} />, sortValue: (r) => r.estCost, align: "right", hideBelow: "sm" },
  ];

  const filters: FilterDef<Row>[] = [
    { id: "status", label: "Status", options: [{ value: "OUT", label: "Out of stock" }, { value: "LOW", label: "Low stock" }], predicate: (r, v) => stockStatus(r.product, r.qty) === v },
    { id: "supplier", label: "Supplier", options: state.suppliers.map((s) => ({ value: s.id, label: s.businessName })), predicate: (r, v) => r.product.supplierId === v },
  ];

  return (
    <>
      <PageHeader
        title="Low Stock"
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Low Stock" }]}
        description="Items at or below their reorder level."
        actions={
          withSupplier.length > 0 ? (
            <ConfirmationDialog
              trigger={
                <Button size="sm" className="h-8">
                  <ClipboardList /> Draft purchase orders
                </Button>
              }
              title="Draft purchase orders?"
              description={`Creates ${supplierCount} draft purchase order${supplierCount === 1 ? "" : "s"} (one per main supplier) with the suggested quantities at the last purchase rate. Nothing is sent to suppliers.`}
              confirmLabel="Create drafts"
              onConfirm={draftOrders}
            />
          ) : undefined
        }
      />
      <InfoNote className="mb-4">Suggested quantity brings stock back to twice the reorder level. Estimated cost uses the last purchase rate (per kg items use the standard weight).</InfoNote>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.product.id}
        searchText={(r) => `${r.product.name} ${r.product.sku} ${r.supplierName}`}
        filters={filters}
        defaultSort={{ id: "qty" }}
        exportFileName="low-stock"
        emptyTitle="Nothing is below its reorder level"
        footer={(visible) => ({ product: <span className="text-xs">{visible.length} items</span>, cost: <Money value={sum(visible, (r) => r.estCost)} decimals={0} className="font-semibold" /> })}
      />
    </>
  );
}
