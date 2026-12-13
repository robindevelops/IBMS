"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Pencil, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DetailList, SectionCard } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { addDays, DEMO_TODAY } from "@/lib/domain/dates";
import { UNIT_LABELS, formatDate, formatQty, productSpec } from "@/lib/domain/format";
import { lineNet } from "@/lib/domain/invoice";
import { round2 } from "@/lib/domain/money";
import { stockStatus, stockValue } from "@/lib/domain/stock";
import type { StockMovement } from "@/types/domain";
import { MOVEMENT_LABELS, movementHref } from "./movement-labels";
import { AdjustmentDialog } from "./adjustment-dialog";

export function ProductDetailView({ id }: { id: string }) {
  const { state, derived } = useData();
  const product = derived.productById.get(id);

  const movements = useMemo(() => {
    const out: Array<StockMovement & { balance: number }> = [];
    let running = 0;
    for (const m of derived.movements) {
      if (m.productId !== id) continue;
      running = round2(running + m.qty);
      out.push({ ...m, balance: running });
    }
    return out;
  }, [derived.movements, id]);

  const sales = useMemo(() => {
    const out: Array<{ id: string; invoiceId: string; number: string; date: string; customer: string; qty: number; weightKg: number | null; rate: number; amount: number; basis: "UNIT" | "KG" }> = [];
    for (const inv of state.salesInvoices) {
      if (inv.status !== "POSTED") continue;
      for (const l of inv.lines) if (l.productId === id) out.push({ id: l.id, invoiceId: inv.id, number: inv.number, date: inv.date, customer: inv.customerName, qty: l.qty, weightKg: l.weightKg, rate: l.unitPrice, amount: lineNet(l), basis: l.priceBasis });
    }
    return out;
  }, [state.salesInvoices, id]);

  if (!product || product.kind !== "STOCK") return <RecordNotFound entity="Product" backHref="/inventory/products" backLabel="Back to products" />;

  const level = derived.stock.get(id) ?? { qty: 0, weightKg: 0 };
  const status = stockStatus(product, level.qty);
  const category = derived.categoryById.get(product.categoryId);
  const supplier = product.supplierId ? derived.supplierById.get(product.supplierId) : undefined;
  const unit = UNIT_LABELS[product.stockUnit];
  const last30 = sales.filter((s) => s.date > addDays(DEMO_TODAY, -30));
  const sold30 = last30.reduce((s, r) => s + r.qty, 0);
  // List price per stock unit (per-kg items: rate × standard weight), comparable with average cost
  const listPerUnit = product.priceBasis === "KG" ? product.sellingPrice * (product.weightKgPerUnit ?? 0) : product.sellingPrice;
  const daysCover = sold30 > 0 ? Math.floor(level.qty / (sold30 / 30)) : null;

  const movementColumns: Column<(typeof movements)[number]>[] = [
    { id: "date", header: "Date", cell: (m) => formatDate(m.date), sortValue: (m) => m.date },
    { id: "type", header: "Type", cell: (m) => <StatusBadge tone={m.qty >= 0 ? "success" : "info"} label={MOVEMENT_LABELS[m.type]} />, sortValue: (m) => m.type },
    { id: "doc", header: "Document", cell: (m) => (movementHref(m) ? <Link href={movementHref(m)!} className="num text-primary hover:underline">{m.sourceNumber}</Link> : <span className="num">{m.sourceNumber}</span>), sortValue: (m) => m.sourceNumber },
    { id: "wh", header: "Warehouse", cell: (m) => derived.warehouseById.get(m.warehouseId)?.name, sortValue: (m) => derived.warehouseById.get(m.warehouseId)?.name ?? "", hideBelow: "md" },
    { id: "in", header: "In", cell: (m) => (m.qty > 0 ? <span className="num text-success">+{formatQty(m.qty)}</span> : ""), sortValue: (m) => Math.max(m.qty, 0), align: "right" },
    { id: "out", header: "Out", cell: (m) => (m.qty < 0 ? <span className="num">{formatQty(-m.qty)}</span> : ""), sortValue: (m) => Math.max(-m.qty, 0), align: "right" },
    { id: "balance", header: "Balance", cell: (m) => <span className="num font-medium">{formatQty(m.balance)}</span>, sortValue: (m) => m.balance, align: "right" },
    { id: "note", header: "Note", cell: (m) => <span className="line-clamp-1 text-xs text-muted-foreground">{m.note}</span>, exportValue: (m) => m.note, hideBelow: "lg" },
  ];

  const salesColumns: Column<(typeof sales)[number]>[] = [
    { id: "number", header: "Invoice", cell: (s) => <Link href={`/sales/invoices/${s.invoiceId}`} className="num text-primary hover:underline">{s.number}</Link>, sortValue: (s) => s.number },
    { id: "date", header: "Date", cell: (s) => formatDate(s.date), sortValue: (s) => s.date },
    { id: "customer", header: "Customer", cell: (s) => s.customer, sortValue: (s) => s.customer },
    { id: "qty", header: "Qty", cell: (s) => <Qty value={s.qty} unit={unit} weightKg={s.weightKg} />, sortValue: (s) => s.qty, align: "right" },
    { id: "rate", header: "Rate", cell: (s) => <span><Money value={s.rate} />{s.basis === "KG" && <span className="text-xs text-muted-foreground">/kg</span>}</span>, sortValue: (s) => s.rate, align: "right" },
    { id: "amount", header: "Amount", cell: (s) => <Money value={s.amount} />, sortValue: (s) => s.amount, align: "right" },
  ];

  return (
    <>
      <PageHeader
        title={product.name}
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Products", href: "/inventory/products" }, { label: product.sku }]}
        description={`${product.sku} · ${category?.name ?? ""}`}
        meta={
          <>
            <StatusBadge status={status} />
            {!product.isActive && <StatusBadge status="INACTIVE" />}
          </>
        }
        actions={
          <>
            <AdjustmentDialog
              productId={product.id}
              trigger={
                <Button variant="outline" size="sm">
                  <SlidersHorizontal /> Adjust stock
                </Button>
              }
            />
            <Button asChild size="sm" className="h-8">
              <Link href={`/inventory/products/${product.id}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="In stock (all warehouses)" emphasis={status === "OK" ? "success" : status === "LOW" ? "warning" : "danger"} value={<Qty value={level.qty} unit={unit} />} hint={product.tracksWeight ? `≈ ${formatQty(level.weightKg, 1)} kg on record · reorder at ${formatQty(product.minStock)}` : `Reorder at ${formatQty(product.minStock)} ${unit}`} />
        <StatCard label="Stock value (avg. cost)" value={<Money value={stockValue(product, level.qty)} decimals={0} />} hint={<>Avg cost <Money value={product.avgCost} /> per {unit.toLowerCase()}</>} />
        <StatCard label="Sold in last 30 days" value={<Qty value={sold30} unit={unit} />} hint={`${last30.length} invoice line${last30.length === 1 ? "" : "s"}`} />
        <StatCard label="Days of cover" value={daysCover == null ? "—" : `${daysCover} days`} hint="At the last 30 days' selling rate" />
      </div>

      <Tabs defaultValue="overview" className="mt-4">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="movements">Stock ledger ({movements.length})</TabsTrigger>
          <TabsTrigger value="sales">Sales ({sales.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <SectionCard title="Product details" className="lg:col-span-2">
            <DetailList
              items={[
                { label: "SKU", value: product.sku },
                { label: "Barcode", value: product.barcode },
                { label: "Category", value: category?.name },
                { label: "Brand / mill", value: product.brand },
                { label: "Material", value: product.material },
                { label: "Size / spec", value: productSpec(product) },
                { label: "Standard weight", value: product.weightKgPerUnit ? `${formatQty(product.weightKgPerUnit, 2)} kg per ${unit.toLowerCase()}` : "" },
                { label: "Stock unit", value: unit },
                { label: "Main supplier", value: supplier ? <Link href={`/suppliers/${supplier.id}`} className="text-primary hover:underline">{supplier.businessName}</Link> : "" },
                { label: "Description", value: product.description },
              ]}
            />
          </SectionCard>
          <div className="space-y-4">
            <SectionCard title="Pricing">
              <DetailList
                columns={1}
                items={[
                  { label: `Selling price (per ${product.priceBasis === "KG" ? "kg" : unit.toLowerCase()})`, value: <Money value={product.sellingPrice} /> },
                  { label: "Last purchase price", value: <Money value={product.purchasePrice} /> },
                  { label: `Average cost (per ${unit.toLowerCase()})`, value: <Money value={product.avgCost} /> },
                  { label: "Margin on list price", value: listPerUnit ? `${(((listPerUnit - product.avgCost) / listPerUnit) * 100).toFixed(1)}%` : "" },
                ]}
              />
            </SectionCard>
            <SectionCard title="Stock by warehouse" contentClassName="p-0">
              <ul className="divide-y text-sm">
                {state.warehouses.map((w) => {
                  const q = derived.stockByWarehouse.get(`${product.id}|${w.id}`)?.qty ?? 0;
                  return (
                    <li key={w.id} className="flex items-center justify-between px-4 py-2">
                      <span>{w.name}</span>
                      <Qty value={q} unit={unit} className={q === 0 ? "text-muted-foreground" : "font-medium"} />
                    </li>
                  );
                })}
              </ul>
            </SectionCard>
          </div>
        </TabsContent>
        <TabsContent value="movements" className="mt-3">
          <DataTable data={movements} columns={movementColumns} getRowId={(m: StockMovement) => m.id} defaultSort={{ id: "date", desc: true }} exportFileName={`stock-ledger-${product.sku}`} dense emptyTitle="No stock movements" />
        </TabsContent>
        <TabsContent value="sales" className="mt-3">
          <DataTable data={sales} columns={salesColumns} getRowId={(s) => s.id} searchText={(s) => `${s.number} ${s.customer}`} searchPlaceholder="Search invoice or customer…" defaultSort={{ id: "date", desc: true }} exportFileName={`sales-${product.sku}`} dense emptyTitle="Not sold yet" />
        </TabsContent>
      </Tabs>
    </>
  );
}
