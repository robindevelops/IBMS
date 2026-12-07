"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { FutureFeatureButton } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { UNIT_LABELS, productSpec } from "@/lib/domain/format";
import { sum } from "@/lib/domain/money";
import { stockStatus, stockValue, type StockStatus } from "@/lib/domain/stock";
import type { Product } from "@/types/domain";

interface ProductRow {
  product: Product;
  category: string;
  rootCategoryId: string;
  qty: number;
  weightKg: number;
  value: number;
  status: StockStatus;
}

export function ProductsListView() {
  const { state, derived } = useData();

  const rows = useMemo<ProductRow[]>(
    () =>
      state.products
        .filter((p) => p.kind === "STOCK")
        .map((p) => {
          const level = derived.stock.get(p.id);
          const qty = level?.qty ?? 0;
          const cat = derived.categoryById.get(p.categoryId);
          return {
            product: p,
            category: cat?.name ?? "—",
            rootCategoryId: cat?.parentId ?? cat?.id ?? "",
            qty,
            weightKg: level?.weightKg ?? 0,
            value: stockValue(p, qty),
            status: stockStatus(p, qty),
          };
        }),
    [state.products, derived],
  );

  const columns: Column<ProductRow>[] = [
    {
      id: "name",
      header: "Product",
      cell: (r) => (
        <div className="min-w-[200px]">
          <div className="font-medium text-foreground">{r.product.name}</div>
          <div className="text-xs text-muted-foreground">
            {r.product.sku}
            {!r.product.isActive && <StatusBadge status="INACTIVE" className="ms-2" />}
          </div>
        </div>
      ),
      sortValue: (r) => r.product.name,
      exportValue: (r) => r.product.name,
    },
    { id: "category", header: "Category", cell: (r) => <span className="text-xs">{r.category}</span>, sortValue: (r) => r.category, hideBelow: "md" },
    { id: "spec", header: "Size / spec", cell: (r) => <span className="text-xs text-muted-foreground">{productSpec(r.product) || r.product.material || "—"}</span>, exportValue: (r) => productSpec(r.product), hideBelow: "lg" },
    { id: "stock", header: "In stock", cell: (r) => <Qty value={r.qty} unit={UNIT_LABELS[r.product.stockUnit]} weightKg={r.product.tracksWeight ? r.weightKg : null} />, sortValue: (r) => r.qty, align: "right" },
    { id: "price", header: "Selling price", cell: (r) => <span><Money value={r.product.sellingPrice} decimals={0} /><span className="text-xs text-muted-foreground">/{r.product.priceBasis === "KG" ? "kg" : UNIT_LABELS[r.product.stockUnit].toLowerCase()}</span></span>, sortValue: (r) => r.product.sellingPrice, align: "right", hideBelow: "sm" },
    { id: "value", header: "Stock value", cell: (r) => <Money value={r.value} decimals={0} />, sortValue: (r) => r.value, align: "right", hideBelow: "md" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} />, sortValue: (r) => r.status },
  ];

  const filters: FilterDef<ProductRow>[] = [
    {
      id: "category",
      label: "Category",
      options: state.categories.filter((c) => c.id !== "cat-services").map((c) => ({ value: c.id, label: c.parentId ? `— ${c.name}` : c.name })),
      predicate: (r, v) => r.product.categoryId === v || r.rootCategoryId === v,
    },
    {
      id: "status",
      label: "Stock",
      options: [
        { value: "OK", label: "In stock" },
        { value: "LOW", label: "Low stock" },
        { value: "OUT", label: "Out of stock" },
      ],
      predicate: (r, v) => r.status === v,
    },
    {
      id: "basis",
      label: "Sold per",
      options: [
        { value: "UNIT", label: "Per unit / sheet" },
        { value: "KG", label: "Per kg" },
      ],
      predicate: (r, v) => r.product.priceBasis === v,
    },
    {
      id: "active",
      label: "Active",
      options: [
        { value: "yes", label: "Active" },
        { value: "no", label: "Inactive" },
      ],
      predicate: (r, v) => r.product.isActive === (v === "yes"),
    },
  ];

  return (
    <>
      <PageHeader
        title="Products"
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Products" }]}
        description={`${rows.length} stock items: sheets, plates, trailer parts, sections and hardware.`}
        actions={
          <>
            <FutureFeatureButton feature="Importing products from Excel">
              <Upload /> Import
            </FutureFeatureButton>
            <Button asChild size="sm" className="h-8">
              <Link href="/inventory/products/new">
                <Plus /> Add product
              </Link>
            </Button>
          </>
        }
      />
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.product.id}
        searchText={(r) => `${r.product.name} ${r.product.sku} ${r.product.barcode} ${r.category} ${productSpec(r.product)} ${r.product.material}`}
        searchPlaceholder="Search name, SKU, size or material…"
        filters={filters}
        defaultSort={{ id: "name" }}
        rowHref={(r) => `/inventory/products/${r.product.id}`}
        exportFileName="products"
        pageSize={25}
        footer={(visible) => ({ name: <span className="text-xs">{visible.length} products</span>, value: <Money value={sum(visible, (r) => r.value)} decimals={0} className="font-semibold" /> })}
      />
    </>
  );
}
