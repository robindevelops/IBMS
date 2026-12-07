"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Banknote, Boxes, HandCoins, Landmark, PackagePlus, Receipt, Scale, TrendingUp, Truck, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DonutChart, TrendChart } from "@/components/charts/charts";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { SectionCard, InfoNote } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, percentChange } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { cashAndBank, compareMetrics, inventoryValue, invoiceRow, lowStockProducts, monthlySeries, topProducts } from "@/lib/data/selectors";
import { DATE_PRESET_LABELS, isWithin } from "@/lib/domain/dates";
import { PAYMENT_METHOD_LABELS, UNIT_LABELS, formatDate } from "@/lib/domain/format";

export function DashboardView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const range = filter.range;

  const { current, previous } = useMemo(() => compareMetrics(state, derived, range), [state, derived, range]);
  const money = useMemo(() => cashAndBank(state, derived, range.to), [state, derived, range.to]);
  const stockValue = useMemo(() => inventoryValue(state, derived), [state, derived]);
  const low = useMemo(() => lowStockProducts(state, derived), [state, derived]);
  const monthly = useMemo(() => monthlySeries(state, derived, range.to, 6), [state, derived, range.to]);
  const top = useMemo(() => topProducts(state, derived, range, 6), [state, derived, range]);
  const expenseMix = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of state.expenses) {
      if (!isWithin(e.date, range)) continue;
      const name = derived.expenseCategoryById.get(e.categoryId)?.name ?? "Other";
      map.set(name, (map.get(name) ?? 0) + e.amount);
    }
    return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [state.expenses, derived, range]);
  const recentInvoices = useMemo(() => [...state.salesInvoices].sort((a, b) => (a.date === b.date ? b.number.localeCompare(a.number) : b.date.localeCompare(a.date))).slice(0, 7).map((i) => invoiceRow(i, derived)), [state.salesInvoices, derived]);
  const recentTransactions = useMemo(() => {
    const pays = state.payments.map((p) => ({ id: p.id, date: p.date, number: p.number, label: p.partyType === "CUSTOMER" ? (derived.customerById.get(p.partyId)?.businessName ?? "") : (derived.supplierById.get(p.partyId)?.businessName ?? ""), kind: p.direction === "RECEIPT" ? "Receipt" : p.partyType === "SUPPLIER" ? "Supplier payment" : "Refund", method: PAYMENT_METHOD_LABELS[p.method], amount: p.direction === "RECEIPT" ? p.amount : -p.amount }));
    const exps = state.expenses.map((e) => ({ id: e.id, date: e.date, number: e.number, label: e.description, kind: "Expense", method: PAYMENT_METHOD_LABELS[e.method], amount: -e.amount }));
    return [...pays, ...exps].sort((a, b) => (a.date === b.date ? b.number.localeCompare(a.number) : b.date.localeCompare(a.date))).slice(0, 7);
  }, [state.payments, state.expenses, derived]);

  const periodName = filter.preset === "custom" ? "selected period" : DATE_PRESET_LABELS[filter.preset].toLowerCase();

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Business overview for ${periodName}. Revenue, profit and cash are shown separately — revenue is never profit.`}
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button asChild size="sm" className="h-8">
              <Link href="/sales/new">
                <Receipt />
                New sale
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sales revenue" icon={Receipt} emphasis="primary" value={<Money value={current.netRevenue} decimals={0} />} delta={percentChange(current.netRevenue, previous.netRevenue)} hint={`${current.invoiceCount} invoices · net of returns & discounts`} href="/sales/invoices" />
        <StatCard label="Gross profit" icon={TrendingUp} emphasis="success" value={<Money value={current.grossProfit} decimals={0} />} delta={percentChange(current.grossProfit, previous.grossProfit)} hint={`Revenue − cost of goods sold · ${current.netRevenue ? ((current.grossProfit / current.netRevenue) * 100).toFixed(1) : "0.0"}% margin`} href="/accounts/financial-reports" />
        <StatCard label="Net profit" icon={Scale} emphasis="success" value={<Money value={current.netProfit} decimals={0} colorize />} delta={percentChange(current.netProfit, previous.netProfit)} hint="Gross profit − operating expenses" href="/accounts/financial-reports" />
        <StatCard label="Cash received" icon={HandCoins} emphasis="primary" value={<Money value={current.receipts} decimals={0} />} delta={percentChange(current.receipts, previous.receipts)} hint="Money actually collected (not profit)" href="/sales/payments" />
        <StatCard label="Purchases" icon={PackagePlus} value={<Money value={current.purchases} decimals={0} />} delta={percentChange(current.purchases, previous.purchases)} deltaGoodWhenUp={false} hint="Supplier bills posted" href="/purchases/bills" />
        <StatCard label="Expenses" icon={Wallet} value={<Money value={current.expenses} decimals={0} />} delta={percentChange(current.expenses, previous.expenses)} deltaGoodWhenUp={false} hint="Operating expenses paid" href="/expenses/all" />
        <StatCard label="Payments to suppliers" icon={Truck} value={<Money value={current.payments} decimals={0} />} hint="Paid against supplier balances" href="/suppliers/outstanding" />
        <StatCard label="Machine service revenue" icon={Banknote} value={<Money value={current.machineRevenue} decimals={0} />} delta={percentChange(current.machineRevenue, previous.machineRevenue)} hint="All three press machines" href="/machines/revenue" />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Cash in hand" icon={Wallet} value={<Money value={money.cash} decimals={0} />} hint={`Bank: ${Math.round(money.bank).toLocaleString("en-US")} · as of ${formatDate(range.to)}`} href="/accounts/cash" />
        <StatCard label="Customers owe us" icon={Users} emphasis="warning" value={<Money value={derived.receivables.total} decimals={0} />} hint="Outstanding credit (khata), all customers" href="/customers/outstanding" />
        <StatCard label="We owe suppliers" icon={Landmark} emphasis="danger" value={<Money value={derived.payables.total} decimals={0} />} hint="Outstanding supplier balances" href="/suppliers/outstanding" />
        <StatCard label="Inventory value (at cost)" icon={Boxes} value={<Money value={stockValue} decimals={0} />} hint={`${low.length} products at or below minimum`} href="/inventory/valuation" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <SectionCard title="Monthly sales and profit" description="Last 6 months up to the end of the selected period" className="xl:col-span-2">
          <TrendChart
            data={monthly}
            xKey="month"
            series={[
              { key: "revenue", label: "Revenue" },
              { key: "grossProfit", label: "Gross profit", color: "var(--chart-2)" },
              { key: "netProfit", label: "Net profit", color: "var(--chart-3)", type: "line" },
            ]}
          />
        </SectionCard>
        <SectionCard title="Expenses by category" description={`For ${periodName}`}>
          {expenseMix.length ? <DonutChart data={expenseMix} height={280} /> : <EmptyState title="No expenses in this period" />}
        </SectionCard>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <SectionCard
          title="Recent invoices"
          className="xl:col-span-2"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href="/sales/invoices">
                View all <ArrowRight className="rtl:rotate-180" />
              </Link>
            </Button>
          }
          contentClassName="p-0"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Invoice</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden md:table-cell">Date</TableHead>
                <TableHead className="text-end">Total</TableHead>
                <TableHead className="pe-4 text-end">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentInvoices.map((r) => (
                <TableRow key={r.invoice.id}>
                  <TableCell className="ps-4">
                    <Link href={`/sales/invoices/${r.invoice.id}`} className="font-medium text-primary hover:underline">
                      {r.invoice.number}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate">{r.invoice.customerName}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{formatDate(r.invoice.date)}</TableCell>
                  <TableCell className="text-end">
                    <Money value={r.total} decimals={0} />
                  </TableCell>
                  <TableCell className="pe-4 text-end">
                    <StatusBadge status={r.paymentState} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SectionCard>
        <SectionCard
          title="Low-stock alerts"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href="/inventory/low-stock">
                View all <ArrowRight className="rtl:rotate-180" />
              </Link>
            </Button>
          }
          contentClassName="p-0"
        >
          {low.length === 0 ? (
            <EmptyState title="All products above minimum stock" />
          ) : (
            <ul className="divide-y">
              {low.slice(0, 7).map(({ product, qty }) => (
                <li key={product.id} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/inventory/products/${product.id}`} className="block truncate text-sm font-medium hover:underline">
                      {product.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      Min {product.minStock} {UNIT_LABELS[product.stockUnit]}
                    </div>
                  </div>
                  <Qty value={qty} unit={UNIT_LABELS[product.stockUnit]} className="text-sm" />
                  <StatusBadge status={qty <= 0 ? "OUT" : "LOW"} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <SectionCard title="Best-selling products" description={`By revenue, ${periodName}`} contentClassName="p-0">
          {top.length === 0 ? (
            <EmptyState title="No sales in this period" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Product</TableHead>
                  <TableHead className="text-end">Qty</TableHead>
                  <TableHead className="pe-4 text-end">Revenue</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {top.map((t) => (
                  <TableRow key={t.product.id}>
                    <TableCell className="max-w-[200px] truncate ps-4">
                      <Link href={`/inventory/products/${t.product.id}`} className="hover:underline">
                        {t.product.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-end">
                      <Qty value={t.qty} unit={UNIT_LABELS[t.product.stockUnit]} />
                    </TableCell>
                    <TableCell className="pe-4 text-end">
                      <Money value={t.revenue} decimals={0} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>
        <SectionCard title="Recent transactions" description="Receipts, payments and expenses" className="xl:col-span-2" contentClassName="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-4">Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="hidden md:table-cell">Method</TableHead>
                <TableHead className="pe-4 text-end">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentTransactions.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="ps-4 text-muted-foreground">{formatDate(t.date)}</TableCell>
                  <TableCell>
                    <StatusBadge tone={t.amount >= 0 ? "success" : t.kind === "Expense" ? "warning" : "info"} label={t.kind} />
                  </TableCell>
                  <TableCell className="max-w-[260px] truncate">{t.label}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{t.method}</TableCell>
                  <TableCell className="pe-4 text-end">
                    <Money value={t.amount} decimals={0} className={t.amount >= 0 ? "text-success" : undefined} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SectionCard>
      </div>

      <InfoNote className="mt-4">
        Figures are calculated from fictional demo data dated around {formatDate(range.to)}. Profit uses cost of goods sold recorded at the time of each sale (moving-average cost), and
        cash received is reported separately from revenue because credit sales bring in no cash on the day.
      </InfoNote>
    </>
  );
}
