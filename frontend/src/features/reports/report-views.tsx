"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Clock, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AgingTable, type AgingRow } from "@/components/business/aging-table";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter, type DateFilterValue } from "@/components/shared/date-range-picker";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { downloadCSV } from "@/lib/download";
import { invoiceRow, purchaseRow, type InvoiceRow } from "@/lib/data/selectors";
import { DEMO_TODAY, addDays, addMonths, endOfMonth, isWithin, monthKey, monthLabel, startOfMonth, type DateRange } from "@/lib/domain/dates";
import { UNIT_LABELS, formatDate, formatQty } from "@/lib/domain/format";
import { lineNet, purchaseLineTotal } from "@/lib/domain/invoice";
import { balanceOf, profitAndLoss } from "@/lib/domain/journal";
import { returnValue } from "@/lib/domain/ledger";
import { JOB_STATUS_LABELS, jobCharge } from "@/lib/domain/machines";
import { round2, sum } from "@/lib/domain/money";
import { stockStatus, stockValue } from "@/lib/domain/stock";
import { cn } from "@/lib/utils";
import type { JobStatus } from "@/types/domain";
import { REPORTS, type ReportDef, reportBySlug } from "./report-catalog";

/* ------------------------------------------------------------------ */
/* Catalog                                                            */
/* ------------------------------------------------------------------ */

export function ReportsCatalogView() {
  const groups = [...new Set(REPORTS.map((r) => r.group))];
  return (
    <>
      <PageHeader title="Reports" description="Every report is calculated from the same records as the rest of the system, can be filtered by date, printed and exported to CSV (opens in Excel)." />
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g}>
            <h2 className="mb-2 text-sm font-semibold text-muted-foreground">{g}</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {REPORTS.filter((r) => r.group === g).map((r) => {
                const body = (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary"><r.icon className="size-4.5" /></div>
                      {r.planned ? <StatusBadge tone="neutral" label="Planned" /> : <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />}
                    </div>
                    <div className="mt-3 font-medium">{r.title}</div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{r.planned ?? r.description}</p>
                  </>
                );
                return r.planned ? (
                  <div key={r.slug} className="rounded-lg border border-dashed bg-muted/30 p-4" aria-disabled>
                    {body}
                  </div>
                ) : (
                  <Link key={r.slug} href={`/reports/${r.slug}`} className="group rounded-lg border bg-card p-4 shadow-xs transition-colors hover:border-primary/50">
                    {body}
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Shell                                                              */
/* ------------------------------------------------------------------ */

function ReportShell({ def, filter, onFilter, controls, onExport, children }: { def: ReportDef; filter?: DateFilterValue; onFilter?: (v: DateFilterValue) => void; controls?: ReactNode; onExport?: () => void; children: ReactNode }) {
  const { state } = useData();
  return (
    <>
      <PageHeader
        title={def.title}
        breadcrumbs={[{ label: "Reports", href: "/reports" }, { label: def.title }]}
        description={def.description}
        actions={
          <>
            {controls}
            {filter && onFilter && <DateRangePicker value={filter} onChange={onFilter} />}
            {onExport && <Button variant="outline" onClick={onExport}><Download /> Export CSV</Button>}
            <Button variant="outline" onClick={() => window.print()}><Printer /> Print</Button>
          </>
        }
      />
      <div className="print-area">
        <div className="mb-3 hidden text-sm print:block">
          <div className="font-semibold">{state.settings.businessName} — {def.title}</div>
          <div className="text-muted-foreground">{filter ? `${formatDate(filter.range.from)} to ${formatDate(filter.range.to)}` : "As of today"} · Demonstration data</div>
        </div>
        {children}
      </div>
    </>
  );
}

function GroupBy<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: Array<[T, string]> }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger className="w-[180px]" aria-label="Group by"><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map(([v, l]) => <SelectItem key={v} value={v}>Group: {l}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

interface GroupRow {
  key: string;
  label: ReactNode;
  exportLabel: string;
  count: number;
  qty?: number;
  weight?: number;
  amount: number;
  cost?: number;
  profit?: number;
  outstanding?: number;
}

function groupColumns(opts: { first: string; countLabel: string; showQty?: boolean; showProfit?: boolean; showOutstanding?: boolean }): Column<GroupRow>[] {
  return [
    { id: "label", header: opts.first, cell: (r) => r.label, sortValue: (r) => r.exportLabel, exportValue: (r) => r.exportLabel },
    { id: "count", header: opts.countLabel, cell: (r) => r.count, sortValue: (r) => r.count, align: "right" },
    ...(opts.showQty ? [
      { id: "qty", header: "Qty", cell: (r: GroupRow) => formatQty(r.qty ?? 0), sortValue: (r: GroupRow) => r.qty ?? 0, align: "right" as const },
      { id: "weight", header: "Weight (kg)", cell: (r: GroupRow) => (r.weight ? formatQty(r.weight, 0) : "—"), sortValue: (r: GroupRow) => r.weight ?? 0, align: "right" as const, hideBelow: "md" as const },
    ] : []),
    { id: "amount", header: "Amount", cell: (r) => <Money value={r.amount} className="font-medium" />, sortValue: (r) => r.amount, align: "right" },
    ...(opts.showProfit ? [
      { id: "profit", header: "Gross profit", cell: (r: GroupRow) => <Money value={r.profit ?? 0} colorize />, sortValue: (r: GroupRow) => r.profit ?? 0, align: "right" as const, hideBelow: "sm" as const },
      { id: "margin", header: "Margin", cell: (r: GroupRow) => <span className="num text-xs">{r.amount ? (((r.profit ?? 0) / r.amount) * 100).toFixed(1) : "0.0"}%</span>, sortValue: (r: GroupRow) => (r.amount ? (r.profit ?? 0) / r.amount : 0), align: "right" as const, hideBelow: "md" as const },
    ] : []),
    ...(opts.showOutstanding ? [{ id: "outstanding", header: "Unpaid", cell: (r: GroupRow) => <Money value={r.outstanding ?? 0} hideZero />, sortValue: (r: GroupRow) => r.outstanding ?? 0, align: "right" as const, hideBelow: "sm" as const }] : []),
  ];
}

const groupFooter = (rows: readonly GroupRow[]) => ({
  label: <span className="text-xs">{rows.length} rows</span>,
  count: <span className="num">{sum(rows, (r) => r.count)}</span>,
  qty: <span className="num">{formatQty(sum(rows, (r) => r.qty ?? 0))}</span>,
  amount: <Money value={sum(rows, (r) => r.amount)} className="font-semibold" />,
  profit: <Money value={sum(rows, (r) => r.profit ?? 0)} colorize className="font-semibold" />,
  outstanding: <Money value={sum(rows, (r) => r.outstanding ?? 0)} className="font-semibold" />,
});

/* ------------------------------------------------------------------ */
/* Sales                                                              */
/* ------------------------------------------------------------------ */

type SalesGroup = "invoice" | "day" | "customer" | "salesperson" | "product";

function SalesReport({ def }: { def: ReportDef }) {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const [group, setGroup] = useState<SalesGroup>("invoice");
  const [kind, setKind] = useState<"all" | "GOODS" | "MACHINE_SERVICE">("all");
  const invoices = useMemo(
    () => state.salesInvoices.filter((i) => i.status === "POSTED" && isWithin(i.date, filter.range) && (kind === "all" || i.kind === kind)).map((i) => invoiceRow(i, derived)),
    [state.salesInvoices, filter.range, kind, derived],
  );
  const totals = { amount: sum(invoices, (r) => r.total), profit: sum(invoices, (r) => r.profit), outstanding: sum(invoices, (r) => r.outstanding) };

  const grouped = useMemo<GroupRow[]>(() => {
    if (group === "invoice") return [];
    const m = new Map<string, GroupRow>();
    const add = (key: string, label: ReactNode, exportLabel: string, d: Partial<GroupRow> & { amount: number }, countDoc = true) => {
      const r = m.get(key) ?? { key, label, exportLabel, count: 0, qty: 0, weight: 0, amount: 0, cost: 0, profit: 0, outstanding: 0 };
      if (countDoc) r.count += 1;
      r.qty! += d.qty ?? 0;
      r.weight! += d.weight ?? 0;
      r.amount += d.amount;
      r.cost! += d.cost ?? 0;
      r.profit! += d.profit ?? 0;
      r.outstanding! += d.outstanding ?? 0;
      m.set(key, r);
    };
    for (const row of invoices) {
      const inv = row.invoice;
      if (group === "product") {
        for (const l of inv.lines) {
          const p = derived.productById.get(l.productId);
          const net = lineNet(l);
          add(l.productId, p ? <Link href={`/inventory/products/${p.id}`} className="hover:text-primary hover:underline">{p.name}</Link> : l.productId, p?.name ?? l.productId, { qty: l.qty, weight: l.weightKg ?? 0, amount: net, cost: l.qty * l.unitCost, profit: net - l.qty * l.unitCost });
        }
        continue;
      }
      const d = { amount: row.total, profit: row.profit, outstanding: row.outstanding };
      if (group === "day") add(inv.date, formatDate(inv.date), inv.date, d);
      else if (group === "customer") {
        const c = derived.customerById.get(inv.customerId);
        add(inv.customerId, c && !c.isWalkIn ? <Link href={`/customers/${c.id}`} className="hover:text-primary hover:underline">{c.businessName}</Link> : "Walk-in customers", c?.businessName ?? inv.customerName, d);
      } else {
        const e = derived.employeeById.get(inv.salespersonId);
        add(inv.salespersonId, e?.name ?? "—", e?.name ?? "", d);
      }
    }
    return [...m.values()].map((r) => ({ ...r, amount: round2(r.amount), profit: round2(r.profit ?? 0), outstanding: round2(r.outstanding ?? 0) }));
  }, [group, invoices, derived]);

  const invoiceColumns: Column<InvoiceRow>[] = [
    { id: "number", header: "Invoice #", cell: (r) => <Link href={`/sales/invoices/${r.invoice.id}`} className="num font-medium hover:text-primary hover:underline">{r.invoice.number}</Link>, sortValue: (r) => r.invoice.number, exportValue: (r) => r.invoice.number },
    { id: "date", header: "Date", cell: (r) => formatDate(r.invoice.date), sortValue: (r) => r.invoice.date },
    { id: "customer", header: "Customer", cell: (r) => <span className="line-clamp-1">{r.invoice.customerName}</span>, sortValue: (r) => r.invoice.customerName, exportValue: (r) => r.invoice.customerName },
    { id: "kind", header: "Type", cell: (r) => (r.invoice.kind === "GOODS" ? "Goods" : "Machine"), hideBelow: "lg" },
    { id: "amount", header: "Total", cell: (r) => <Money value={r.total} className="font-medium" />, sortValue: (r) => r.total, align: "right" },
    { id: "profit", header: "Gross profit", cell: (r) => <Money value={r.profit} colorize />, sortValue: (r) => r.profit, align: "right", hideBelow: "sm" },
    { id: "outstanding", header: "Unpaid", cell: (r) => <Money value={r.outstanding} hideZero />, sortValue: (r) => r.outstanding, align: "right", hideBelow: "sm" },
    { id: "state", header: "Payment", cell: (r) => <StatusBadge status={r.paymentState} />, sortValue: (r) => r.paymentState, hideBelow: "md" },
  ];
  const invoiceFilters: FilterDef<InvoiceRow>[] = [{ id: "pay", label: "Payment", options: [{ value: "PAID", label: "Paid" }, { value: "PARTIAL", label: "Partially paid" }, { value: "UNPAID", label: "Unpaid" }], predicate: (r, v) => r.paymentState === v }];

  const first = { day: "Date", customer: "Customer", salesperson: "Salesperson", product: "Product", invoice: "" }[group];
  return (
    <ReportShell
      def={def}
      filter={filter}
      onFilter={setFilter}
      controls={
        <>
          <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
            <SelectTrigger className="w-[160px]" aria-label="Invoice type"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sales</SelectItem>
              <SelectItem value="GOODS">Goods only</SelectItem>
              <SelectItem value="MACHINE_SERVICE">Machine services</SelectItem>
            </SelectContent>
          </Select>
          <GroupBy value={group} onChange={setGroup} options={[["invoice", "Invoice"], ["day", "Day"], ["customer", "Customer"], ["salesperson", "Salesperson"], ["product", "Product"]]} />
        </>
      }
    >
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Invoices" value={invoices.length} />
        <StatCard label="Sales (incl. charges & tax)" emphasis="primary" value={<Money value={totals.amount} decimals={0} />} />
        <StatCard label="Gross profit" emphasis="success" value={<Money value={totals.profit} decimals={0} />} hint={totals.amount ? `${((totals.profit / totals.amount) * 100).toFixed(1)}% of sales` : undefined} />
        <StatCard label="Still unpaid" emphasis="warning" value={<Money value={totals.outstanding} decimals={0} />} />
      </div>
      {group === "invoice" ? (
        <DataTable key="inv" data={invoices} columns={invoiceColumns} getRowId={(r) => r.invoice.id} searchText={(r) => `${r.invoice.number} ${r.invoice.customerName}`} filters={invoiceFilters} defaultSort={{ id: "date", desc: true }} pageSize={25} exportFileName="sales-register" footer={(rows) => ({ number: <span className="text-xs">{rows.length} invoices</span>, amount: <Money value={sum(rows, (r) => r.total)} className="font-semibold" />, profit: <Money value={sum(rows, (r) => r.profit)} className="font-semibold" />, outstanding: <Money value={sum(rows, (r) => r.outstanding)} className="font-semibold" /> })} />
      ) : (
        <DataTable key={group} data={grouped} columns={groupColumns({ first, countLabel: group === "product" ? "Lines" : "Invoices", showQty: group === "product", showProfit: true, showOutstanding: group !== "product" })} getRowId={(r) => r.key} searchText={(r) => r.exportLabel} defaultSort={{ id: group === "day" ? "label" : "amount", desc: group !== "day" }} pageSize={25} exportFileName={`sales-by-${group}`} footer={groupFooter} />
      )}
      <InfoNote className="mt-3">Posted invoices only (cancelled invoices excluded). Returns are not deducted here; see the Sales Returns report. Product-level amounts are before invoice-level discounts and charges.</InfoNote>
    </ReportShell>
  );
}

function SalesReturnsReport({ def }: { def: ReportDef }) {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_year");
  const rows = useMemo(() => state.salesReturns.filter((r) => isWithin(r.date, filter.range)), [state.salesReturns, filter.range]);
  const invoiceNumber = new Map(state.salesInvoices.map((i) => [i.id, i.number]));
  const reasons = [...new Set(state.salesReturns.map((r) => r.reason))];
  return (
    <ReportShell def={def} filter={filter} onFilter={setFilter}>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Returns" value={rows.length} />
        <StatCard label="Value returned" emphasis="warning" value={<Money value={sum(rows, returnValue)} decimals={0} />} />
        <StatCard label="Refunded in cash" value={<Money value={sum(rows.filter((r) => r.settlement === "CASH_REFUND"), returnValue)} decimals={0} />} hint="Rest credited to khata" />
      </div>
      <DataTable
        data={rows}
        columns={[
          { id: "number", header: "Return #", cell: (r) => <span className="num font-medium">{r.number}</span>, sortValue: (r) => r.number },
          { id: "date", header: "Date", cell: (r) => formatDate(r.date), sortValue: (r) => r.date },
          { id: "invoice", header: "Invoice", cell: (r) => <Link href={`/sales/invoices/${r.invoiceId}`} className="num text-primary hover:underline">{invoiceNumber.get(r.invoiceId)}</Link>, exportValue: (r) => invoiceNumber.get(r.invoiceId) ?? "" },
          { id: "customer", header: "Customer", cell: (r) => derived.customerById.get(r.customerId)?.businessName ?? "—", sortValue: (r) => derived.customerById.get(r.customerId)?.businessName ?? "" },
          { id: "items", header: "Items", cell: (r) => <span className="line-clamp-1 text-xs">{r.lines.map((l) => `${derived.productById.get(l.productId)?.name} × ${formatQty(l.qty)}`).join(", ")}</span>, exportValue: (r) => r.lines.map((l) => `${derived.productById.get(l.productId)?.name} x ${l.qty}`).join("; "), hideBelow: "lg" },
          { id: "reason", header: "Reason", cell: (r) => r.reason, sortValue: (r) => r.reason, hideBelow: "md" },
          { id: "settlement", header: "Settled by", cell: (r) => (r.settlement === "CASH_REFUND" ? "Cash refund" : "Khata credit"), hideBelow: "md" },
          { id: "value", header: "Value", cell: (r) => <Money value={returnValue(r)} className="font-medium" />, sortValue: returnValue, align: "right" },
        ]}
        filters={[{ id: "reason", label: "Reason", options: reasons.map((r) => ({ value: r, label: r })), predicate: (r, v) => r.reason === v }]}
        getRowId={(r) => r.id}
        searchText={(r) => `${r.number} ${derived.customerById.get(r.customerId)?.businessName ?? ""} ${r.reason}`}
        defaultSort={{ id: "date", desc: true }}
        exportFileName="sales-returns"
        emptyTitle="No returns in this period"
        footer={(v) => ({ value: <Money value={sum(v, returnValue)} className="font-semibold" /> })}
      />
    </ReportShell>
  );
}

/* ------------------------------------------------------------------ */
/* Purchases                                                          */
/* ------------------------------------------------------------------ */

function PurchasesReport({ def }: { def: ReportDef }) {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const [group, setGroup] = useState<"supplier" | "product" | "bill">("supplier");
  const bills = useMemo(() => state.purchases.filter((p) => p.status === "POSTED" && isWithin(p.date, filter.range)).map((p) => purchaseRow(p, derived)), [state.purchases, filter.range, derived]);
  const rows = useMemo<GroupRow[]>(() => {
    const m = new Map<string, GroupRow>();
    for (const b of bills) {
      if (group === "product") {
        for (const l of b.purchase.lines) {
          const p = derived.productById.get(l.productId);
          const r = m.get(l.productId) ?? { key: l.productId, label: p ? <Link href={`/inventory/products/${p.id}`} className="hover:text-primary hover:underline">{p.name}</Link> : l.productId, exportLabel: p?.name ?? "", count: 0, qty: 0, weight: 0, amount: 0 };
          r.count += 1;
          r.qty! += l.qty;
          r.weight! += l.weightKg ?? 0;
          r.amount += purchaseLineTotal(l);
          m.set(l.productId, r);
        }
      } else {
        const key = group === "bill" ? b.purchase.id : b.purchase.supplierId;
        const s = derived.supplierById.get(b.purchase.supplierId);
        const label = group === "bill" ? <Link href={`/purchases/${b.purchase.id}`} className="num hover:text-primary hover:underline">{b.purchase.number} <span className="text-xs text-muted-foreground">({s?.businessName}, {formatDate(b.purchase.date)})</span></Link> : <Link href={`/suppliers/${s?.id}`} className="hover:text-primary hover:underline">{s?.businessName}</Link>;
        const r = m.get(key) ?? { key, label, exportLabel: group === "bill" ? `${b.purchase.number} ${s?.businessName ?? ""}` : (s?.businessName ?? ""), count: 0, amount: 0, outstanding: 0 };
        r.count += 1;
        r.amount += b.total;
        r.outstanding! += b.outstanding;
        m.set(key, r);
      }
    }
    return [...m.values()].map((r) => ({ ...r, amount: round2(r.amount), outstanding: round2(r.outstanding ?? 0) }));
  }, [bills, group, derived]);
  return (
    <ReportShell def={def} filter={filter} onFilter={setFilter} controls={<GroupBy value={group} onChange={setGroup} options={[["supplier", "Supplier"], ["product", "Product"], ["bill", "Bill"]]} />}>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Bills" value={bills.length} />
        <StatCard label="Purchases (incl. freight)" emphasis="primary" value={<Money value={sum(bills, (b) => b.total)} decimals={0} />} />
        <StatCard label="Still unpaid" emphasis="warning" value={<Money value={sum(bills, (b) => b.outstanding)} decimals={0} />} />
      </div>
      <DataTable key={group} data={rows} columns={groupColumns({ first: group === "product" ? "Product" : group === "bill" ? "Bill" : "Supplier", countLabel: group === "product" ? "Lines" : "Bills", showQty: group === "product", showOutstanding: group !== "product" })} getRowId={(r) => r.key} searchText={(r) => r.exportLabel} defaultSort={{ id: "amount", desc: true }} pageSize={25} exportFileName={`purchases-by-${group}`} footer={groupFooter} />
      {group === "product" && <InfoNote className="mt-3">Product amounts exclude freight, which is shown on the bill and spread into landed cost.</InfoNote>}
    </ReportShell>
  );
}

/* ------------------------------------------------------------------ */
/* Inventory                                                          */
/* ------------------------------------------------------------------ */

function InventoryReport({ def }: { def: ReportDef }) {
  const { state, derived } = useData();
  const rows = useMemo(
    () =>
      state.products
        .filter((p) => p.kind === "STOCK")
        .map((p) => {
          const qty = derived.stock.get(p.id)?.qty ?? 0;
          const byWh = state.warehouses.map((w) => derived.stockByWarehouse.get(`${p.id}|${w.id}`)?.qty ?? 0);
          return { p, qty, weight: derived.stock.get(p.id)?.weightKg ?? 0, byWh, value: stockValue(p, qty), status: stockStatus(p, qty) };
        }),
    [state.products, state.warehouses, derived],
  );
  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    { id: "name", header: "Product", cell: (r) => <div><Link href={`/inventory/products/${r.p.id}`} className="font-medium hover:text-primary hover:underline">{r.p.name}</Link><div className="num text-xs text-muted-foreground">{r.p.sku}</div></div>, sortValue: (r) => r.p.name, exportValue: (r) => `${r.p.sku} ${r.p.name}` },
    { id: "category", header: "Category", cell: (r) => <span className="text-xs">{derived.categoryById.get(r.p.categoryId)?.name}</span>, sortValue: (r) => derived.categoryById.get(r.p.categoryId)?.name ?? "", hideBelow: "lg" },
    ...state.warehouses.map((w, i) => ({ id: `wh-${w.id}`, header: w.name, cell: (r: Row) => <span className="num text-xs">{r.byWh[i] ? formatQty(r.byWh[i]) : "—"}</span>, exportValue: (r: Row) => r.byWh[i], align: "right" as const, hideBelow: "md" as const })),
    { id: "qty", header: "On hand", cell: (r) => <span className="num font-medium">{formatQty(r.qty)} <span className="text-xs font-normal text-muted-foreground">{UNIT_LABELS[r.p.stockUnit]}</span></span>, sortValue: (r) => r.qty, exportValue: (r) => r.qty, align: "right" },
    { id: "weight", header: "Weight (kg)", cell: (r) => (r.p.tracksWeight ? formatQty(r.weight, 0) : "—"), sortValue: (r) => r.weight, align: "right", hideBelow: "lg" },
    { id: "cost", header: "Avg cost", cell: (r) => <Money value={r.p.avgCost} />, sortValue: (r) => r.p.avgCost, align: "right", hideBelow: "sm" },
    { id: "value", header: "Value", cell: (r) => <Money value={r.value} decimals={0} className="font-medium" />, sortValue: (r) => r.value, align: "right" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} />, sortValue: (r) => r.status, hideBelow: "sm" },
  ];
  const cats = state.categories.filter((c) => !c.parentId);
  const filters: FilterDef<Row>[] = [
    { id: "status", label: "Status", options: [{ value: "OK", label: "In stock" }, { value: "LOW", label: "Low stock" }, { value: "OUT", label: "Out of stock" }], predicate: (r, v) => r.status === v },
    { id: "cat", label: "Category", options: cats.map((c) => ({ value: c.id, label: c.name })), predicate: (r, v) => r.p.categoryId === v || derived.categoryById.get(r.p.categoryId)?.parentId === v },
  ];
  return (
    <ReportShell def={def}>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Stock value (avg cost)" emphasis="primary" value={<Money value={sum(rows, (r) => r.value)} decimals={0} />} />
        <StatCard label="Products in stock" value={rows.filter((r) => r.qty > 0).length} hint={`of ${rows.length} stock items`} />
        <StatCard label="Low stock" emphasis="warning" value={rows.filter((r) => r.status === "LOW").length} href="/inventory/low-stock" />
        <StatCard label="Out of stock" emphasis="danger" value={rows.filter((r) => r.status === "OUT").length} href="/inventory/low-stock" />
      </div>
      <DataTable data={rows} columns={columns} getRowId={(r) => r.p.id} searchText={(r) => `${r.p.sku} ${r.p.name}`} filters={filters} defaultSort={{ id: "value", desc: true }} pageSize={25} exportFileName="stock-valuation" footer={(v) => ({ value: <Money value={sum(v, (r) => r.value)} decimals={0} className="font-semibold" /> })} />
      <InfoNote className="mt-3">Current quantities as of {formatDate(DEMO_TODAY)}, valued at each product&apos;s moving-average cost. For a past date use Inventory → Valuation.</InfoNote>
    </ReportShell>
  );
}

function StockMovementReport({ def }: { def: ReportDef }) {
  const { derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const rows = useMemo(() => {
    const m = new Map<string, { opening: number; purchased: number; sold: number; returnsIn: number; returnsOut: number; adjusted: number }>();
    for (const mv of derived.movements) {
      if (mv.date > filter.range.to) continue;
      const r = m.get(mv.productId) ?? { opening: 0, purchased: 0, sold: 0, returnsIn: 0, returnsOut: 0, adjusted: 0 };
      if (mv.date < filter.range.from || mv.type === "OPENING") r.opening += mv.qty;
      else if (mv.type === "PURCHASE") r.purchased += mv.qty;
      else if (mv.type === "SALE") r.sold += -mv.qty;
      else if (mv.type === "SALE_RETURN") r.returnsIn += mv.qty;
      else if (mv.type === "PURCHASE_RETURN") r.returnsOut += -mv.qty;
      else r.adjusted += mv.qty;
      m.set(mv.productId, r);
    }
    return [...m].map(([pid, r]) => {
      const closing = r.opening + r.purchased - r.sold + r.returnsIn - r.returnsOut + r.adjusted;
      return { p: derived.productById.get(pid)!, ...r, closing: round2(closing) };
    }).filter((r) => r.p);
  }, [derived.movements, derived.productById, filter.range]);
  type Row = (typeof rows)[number];
  const num = (id: keyof Row & string, header: string, hide?: "md" | "lg"): Column<Row> => ({ id, header, cell: (r) => <span className="num">{(r[id] as number) ? formatQty(r[id] as number) : "—"}</span>, sortValue: (r) => r[id] as number, exportValue: (r) => r[id] as number, align: "right", hideBelow: hide });
  return (
    <ReportShell def={def} filter={filter} onFilter={setFilter}>
      <DataTable
        data={rows}
        columns={[
          { id: "name", header: "Product", cell: (r) => <div><Link href={`/inventory/products/${r.p.id}`} className="font-medium hover:text-primary hover:underline">{r.p.name}</Link><div className="text-xs text-muted-foreground">{UNIT_LABELS[r.p.stockUnit]}</div></div>, sortValue: (r) => r.p.name, exportValue: (r) => r.p.name },
          num("opening", "Opening"),
          num("purchased", "Purchased"),
          num("sold", "Sold"),
          num("returnsIn", "Returned in", "md"),
          num("returnsOut", "Returned out", "md"),
          num("adjusted", "Adjusted / cancelled", "lg"),
          { ...num("closing", "Closing"), cell: (r) => <span className={cn("num font-medium", r.closing < 0 && "text-destructive")}>{formatQty(r.closing)}</span> },
        ]}
        filters={[{ id: "active", label: "Activity", options: [{ value: "moved", label: "Moved in period" }, { value: "still", label: "No movement" }], predicate: (r, v) => (r.purchased + r.sold + r.returnsIn + r.returnsOut + r.adjusted !== 0) === (v === "moved") }]}
        getRowId={(r) => r.p.id}
        searchText={(r) => `${r.p.sku} ${r.p.name}`}
        defaultSort={{ id: "sold", desc: true }}
        pageSize={25}
        exportFileName="stock-movement-summary"
      />
      <InfoNote className="mt-3">Closing = opening + purchased − sold + returned in − returned out ± adjustments. Quantities are in each product&apos;s stock unit.</InfoNote>
    </ReportShell>
  );
}

/* ------------------------------------------------------------------ */
/* Finance                                                            */
/* ------------------------------------------------------------------ */

function monthsIn(range: DateRange, max = 12): DateRange[] {
  const out: DateRange[] = [];
  let m = startOfMonth(range.from);
  while (m <= range.to && out.length < max) {
    const end = endOfMonth(m);
    out.push({ from: m < range.from ? range.from : m, to: end > range.to ? range.to : end });
    m = addMonths(m, 1);
  }
  return out;
}

function MatrixTable({ head, rows }: { head: string[]; rows: Array<{ label: ReactNode; values: number[]; strong?: boolean; negative?: boolean }> }) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
            {head.map((h, i) => <th key={h + i} className={cn("px-3 py-2 font-medium", i === 0 ? "sticky start-0 bg-muted/40 ps-4 text-start" : "text-end")}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={cn("border-b last:border-0", r.strong && "bg-muted/30 font-semibold")}>
              <td className="sticky start-0 bg-card px-3 py-1.5 ps-4">{r.label}</td>
              {r.values.map((v, j) => <td key={j} className="px-3 py-1.5 text-end"><Money value={r.negative ? -v : v} decimals={0} colorize hideZero /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProfitLossReport({ def }: { def: ReportDef }) {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("fiscal_year");
  const months = monthsIn(filter.range);
  const pls = useMemo(() => months.map((m) => profitAndLoss(derived.journal, state.ledgerAccounts, m)), [months, derived.journal, state.ledgerAccounts]);
  const total = profitAndLoss(derived.journal, state.ledgerAccounts, { from: months[0]?.from ?? filter.range.from, to: months.at(-1)?.to ?? filter.range.to });
  const head = ["", ...months.map((m) => monthLabel(monthKey(m.from))), "Total"];
  const line = (label: string, pick: (p: (typeof pls)[number]) => number, opts: { strong?: boolean; negative?: boolean } = {}) => ({ label, values: [...pls.map(pick), pick(total)], ...opts });
  const rows = [
    line("Net revenue", (p) => p.netRevenue, { strong: true }),
    line("Cost of goods sold", (p) => p.cogs, { negative: true }),
    line("Shrinkage / variance", (p) => p.shrinkage, { negative: true }),
    line("Gross profit", (p) => p.grossProfit, { strong: true }),
    line("Other income", (p) => p.otherIncome),
    line("Operating expenses", (p) => p.totalExpenses, { negative: true }),
    line("Net profit", (p) => p.netProfit, { strong: true }),
  ];
  return (
    <ReportShell def={def} filter={filter} onFilter={setFilter} onExport={() => downloadCSV("monthly-profit-loss", [head, ...rows.map((r) => [r.label, ...r.values.map((v) => (r.negative ? -v : v))])])}>
      {months.length >= 12 && filter.preset === "all" && <InfoNote tone="warning" className="mb-3">Showing the first 12 months of the range.</InfoNote>}
      <MatrixTable head={head} rows={rows} />
      <InfoNote className="mt-3">Same calculation as Accounts → Financial Reports, split by calendar month. Margins: gross {total.grossMarginPct.toFixed(1)}%, net {total.netMarginPct.toFixed(1)}% for the whole range.</InfoNote>
    </ReportShell>
  );
}

function ExpensesReport({ def }: { def: ReportDef }) {
  const { state } = useData();
  const [filter, setFilter] = useDateFilter("fiscal_year");
  const months = monthsIn(filter.range);
  const rows = state.expenseCategories
    .map((c) => {
      const values = months.map((m) => round2(sum(state.expenses.filter((x) => x.categoryId === c.id && isWithin(x.date, m)), (x) => x.amount)));
      return { label: c.name as ReactNode, name: c.name, values: [...values, round2(values.reduce((a, b) => a + b, 0))] };
    })
    .filter((r) => r.values.at(-1)! > 0);
  const totals = months.map((_, i) => round2(sum(rows, (r) => r.values[i])));
  const all = [...rows, { label: "Total", name: "Total", values: [...totals, round2(totals.reduce((a, b) => a + b, 0))], strong: true }];
  const head = ["Category", ...months.map((m) => monthLabel(monthKey(m.from))), "Total"];
  return (
    <ReportShell def={def} filter={filter} onFilter={setFilter} onExport={() => downloadCSV("expenses-by-category", [head, ...all.map((r) => [r.name, ...r.values])])}>
      <MatrixTable head={head} rows={all} />
    </ReportShell>
  );
}

function CashBookReport({ def }: { def: ReportDef }) {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const [accountId, setAccountId] = useState("all-cash");
  const rows = useMemo(() => {
    const codes = accountId === "all-cash" ? state.moneyAccounts.filter((a) => a.kind === "CASH").map((a) => a.code) : [derived.accountById.get(accountId)?.code ?? ""];
    const opening = sum(codes, (c) => balanceOf(derived.journal, c, { to: addDays(filter.range.from, -1) }));
    const byDay = new Map<string, { inflow: number; outflow: number }>();
    for (const e of derived.journal) {
      if (!isWithin(e.date, filter.range)) continue;
      for (const l of e.lines) {
        if (!codes.includes(l.accountCode)) continue;
        const d = byDay.get(e.date) ?? { inflow: 0, outflow: 0 };
        d.inflow += l.debit;
        d.outflow += l.credit;
        byDay.set(e.date, d);
      }
    }
    const out: Array<{ date: string; opening: number; inflow: number; outflow: number; closing: number }> = [];
    let running = opening;
    for (const [date, d] of [...byDay].sort(([a], [b]) => a.localeCompare(b))) {
      const open = running;
      running = round2(running + d.inflow - d.outflow);
      out.push({ date, opening: round2(open), inflow: round2(d.inflow), outflow: round2(d.outflow), closing: running });
    }
    return out;
  }, [derived.journal, derived.accountById, state.moneyAccounts, filter.range, accountId]);
  type Row = (typeof rows)[number];
  return (
    <ReportShell
      def={def}
      filter={filter}
      onFilter={setFilter}
      controls={
        <Select value={accountId} onValueChange={setAccountId}>
          <SelectTrigger className="w-[230px]" aria-label="Account"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all-cash">All cash (counter + petty)</SelectItem>
            {state.moneyAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
      }
    >
      <DataTable<Row>
        key={accountId}
        data={rows}
        columns={[
          { id: "date", header: "Date", cell: (r) => formatDate(r.date), sortValue: (r) => r.date },
          { id: "opening", header: "Opening", cell: (r) => <Money value={r.opening} colorize />, align: "right" },
          { id: "inflow", header: "Money in", cell: (r) => <Money value={r.inflow} hideZero className="text-success" />, sortValue: (r) => r.inflow, align: "right" },
          { id: "outflow", header: "Money out", cell: (r) => <Money value={r.outflow} hideZero className="text-destructive" />, sortValue: (r) => r.outflow, align: "right" },
          { id: "closing", header: "Closing", cell: (r) => <Money value={r.closing} colorize className="font-medium" />, align: "right" },
        ]}
        getRowId={(r) => r.date}
        defaultSort={{ id: "date" }}
        pageSize={31}
        exportFileName="cash-book"
        emptyTitle="No cash movement in this period"
        footer={(v) => ({ inflow: <Money value={sum(v, (r) => r.inflow)} className="font-semibold" />, outflow: <Money value={sum(v, (r) => r.outflow)} className="font-semibold" /> })}
      />
      <InfoNote className="mt-3">Includes transfers between own accounts (e.g. cash deposited in the bank shows as money out of cash). Click through to Accounts → Cash for each entry.</InfoNote>
    </ReportShell>
  );
}

/* ------------------------------------------------------------------ */
/* Parties & machines                                                 */
/* ------------------------------------------------------------------ */

function BalancesReport({ def, party }: { def: ReportDef; party: "CUSTOMER" | "SUPPLIER" }) {
  const { state, derived } = useData();
  const rows: AgingRow[] =
    party === "CUSTOMER"
      ? state.customers.filter((c) => !c.isWalkIn).flatMap((c) => {
          const pos = derived.receivables.byCustomer.get(c.id);
          return pos && pos.balance > 0.5 ? [{ id: c.id, name: c.businessName, code: c.code, phone: c.phone, href: `/customers/${c.id}`, balance: pos.balance, aging: pos.aging, lastActivity: pos.lastActivity }] : [];
        })
      : state.suppliers.flatMap((s) => {
          const pos = derived.payables.bySupplier.get(s.id);
          return pos && pos.balance > 0.5 ? [{ id: s.id, name: s.businessName, code: s.code, phone: s.phone, href: `/suppliers/${s.id}`, balance: pos.balance, aging: pos.aging, lastActivity: pos.lastActivity }] : [];
        });
  const total = sum(rows, (r) => r.balance);
  return (
    <ReportShell def={def}>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={party === "CUSTOMER" ? "Total receivable" : "Total payable"} emphasis={party === "CUSTOMER" ? "warning" : "danger"} value={<Money value={total} decimals={0} />} hint={`${rows.length} ${party === "CUSTOMER" ? "customers" : "suppliers"}`} />
        <StatCard label="0–30 days" value={<Money value={sum(rows, (r) => r.aging.current)} decimals={0} />} />
        <StatCard label="31–90 days" value={<Money value={sum(rows, (r) => r.aging.d31_60 + r.aging.d61_90)} decimals={0} />} />
        <StatCard label="Over 90 days" emphasis="danger" value={<Money value={sum(rows, (r) => r.aging.over90)} decimals={0} />} />
      </div>
      <AgingTable rows={rows} exportFileName={party === "CUSTOMER" ? "customer-balances" : "supplier-balances"} />
    </ReportShell>
  );
}

function MachinesReport({ def }: { def: ReportDef }) {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const jobs = state.machineJobs.filter((j) => isWithin(j.startDate, filter.range));
  const statuses = Object.keys(JOB_STATUS_LABELS) as JobStatus[];
  const head = ["Machine", ...statuses.map((s) => JOB_STATUS_LABELS[s]), "Hours", "Value"];
  const rows = state.machines.map((m) => {
    const js = jobs.filter((j) => j.machineId === m.id);
    return { m, counts: statuses.map((s) => js.filter((j) => j.status === s).length), hours: sum(js, (j) => j.hours), value: sum(js.filter((j) => j.status !== "CANCELLED"), jobCharge) };
  });
  return (
    <ReportShell
      def={def}
      filter={filter}
      onFilter={setFilter}
      onExport={() => downloadCSV("machine-jobs-summary", [head, ...rows.map((r) => [r.m.name, ...r.counts, r.hours, r.value])])}
      controls={<Button variant="outline" asChild><Link href="/machines/revenue"><Clock /> Revenue & utilization</Link></Button>}
    >
      <SectionCard title="Jobs by machine and status" description="Jobs started in the period" contentClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground">{head.map((h, i) => <th key={h} className={cn("px-3 py-2 font-medium", i === 0 ? "ps-4 text-start" : "text-end")}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.m.id} className="border-b last:border-0">
                  <td className="px-3 py-2 ps-4"><Link href={`/machines/${r.m.id}`} className="font-medium hover:text-primary hover:underline">{r.m.name}</Link></td>
                  {r.counts.map((c, i) => <td key={i} className="num px-3 py-2 text-end">{c || "—"}</td>)}
                  <td className="num px-3 py-2 text-end">{formatQty(r.hours, 1)}</td>
                  <td className="px-3 py-2 text-end"><Money value={r.value} decimals={0} className="font-medium" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
      <div className="mt-4">
        <DataTable
          data={jobs}
          columns={[
            { id: "number", header: "Job #", cell: (j) => <Link href={`/machines/jobs/${j.id}`} className="num font-medium hover:text-primary hover:underline">{j.number}</Link>, sortValue: (j) => j.number, exportValue: (j) => j.number },
            { id: "date", header: "Start", cell: (j) => formatDate(j.startDate), sortValue: (j) => j.startDate },
            { id: "machine", header: "Machine", cell: (j) => derived.machineById.get(j.machineId)?.code, sortValue: (j) => derived.machineById.get(j.machineId)?.code ?? "" },
            { id: "customer", header: "Customer", cell: (j) => <span className="line-clamp-1">{derived.customerById.get(j.customerId)?.businessName}</span>, sortValue: (j) => derived.customerById.get(j.customerId)?.businessName ?? "" },
            { id: "hours", header: "Hours", cell: (j) => formatQty(j.hours, 1), sortValue: (j) => j.hours, align: "right", hideBelow: "sm" },
            { id: "status", header: "Status", cell: (j) => <StatusBadge status={j.status} />, sortValue: (j) => j.status, exportValue: (j) => JOB_STATUS_LABELS[j.status] },
            { id: "value", header: "Charge", cell: (j) => <Money value={j.status === "CANCELLED" ? 0 : jobCharge(j)} hideZero />, sortValue: (j) => jobCharge(j), align: "right" },
          ]}
          filters={[{ id: "machine", label: "Machine", options: state.machines.map((m) => ({ value: m.id, label: m.name })), predicate: (j, v) => j.machineId === v }]}
          getRowId={(j) => j.id}
          searchText={(j) => `${j.number} ${derived.customerById.get(j.customerId)?.businessName ?? ""}`}
          defaultSort={{ id: "date", desc: true }}
          exportFileName="machine-jobs"
          emptyTitle="No jobs in this period"
        />
      </div>
    </ReportShell>
  );
}

/* ------------------------------------------------------------------ */
/* Router                                                             */
/* ------------------------------------------------------------------ */

export function ReportView({ slug }: { slug: string }) {
  const def = reportBySlug(slug);
  if (!def || def.planned) return <RecordNotFound entity="Report" backHref="/reports" backLabel="Back to reports" />;
  switch (slug) {
    case "sales":
      return <SalesReport def={def} />;
    case "sales-returns":
      return <SalesReturnsReport def={def} />;
    case "purchases":
      return <PurchasesReport def={def} />;
    case "inventory":
      return <InventoryReport def={def} />;
    case "stock-movement":
      return <StockMovementReport def={def} />;
    case "profit-loss":
      return <ProfitLossReport def={def} />;
    case "cash-book":
      return <CashBookReport def={def} />;
    case "expenses":
      return <ExpensesReport def={def} />;
    case "customer-balances":
      return <BalancesReport def={def} party="CUSTOMER" />;
    case "supplier-balances":
      return <BalancesReport def={def} party="SUPPLIER" />;
    case "machines":
      return <MachinesReport def={def} />;
    default:
      return <RecordNotFound entity="Report" backHref="/reports" backLabel="Back to reports" />;
  }
}
