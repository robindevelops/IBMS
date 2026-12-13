"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, HandCoins, Plus, Receipt, ReceiptText, Undo2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DonutChart, RankingChart, TrendChart } from "@/components/charts/charts";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, percentChange } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { cashCreditSplit, compareMetrics, salesByCategory, salesBySalesperson, salesSeries, topCustomers, topProducts } from "@/lib/data/selectors";
import { isWithin } from "@/lib/domain/dates";
import { returnValue } from "@/lib/domain/ledger";
import { sum } from "@/lib/domain/money";

export function SalesOverviewView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const range = filter.range;

  const { current, previous } = useMemo(() => compareMetrics(state, derived, range), [state, derived, range]);
  const series = useMemo(() => salesSeries(state, range), [state, range]);
  const byCategory = useMemo(() => salesByCategory(state, derived, range), [state, derived, range]);
  const products = useMemo(() => topProducts(state, derived, range, 8), [state, derived, range]);
  const customers = useMemo(() => topCustomers(state, derived, range, 8), [state, derived, range]);
  const people = useMemo(() => salesBySalesperson(state, derived, range), [state, derived, range]);
  const split = useMemo(() => cashCreditSplit(state, range), [state, range]);
  const returns = state.salesReturns.filter((r) => isWithin(r.date, range));
  const returnsValue = sum(returns, returnValue);
  const avg = current.invoiceCount ? split.total / current.invoiceCount : 0;

  return (
    <>
      <PageHeader
        title="Sales"
        description="Sales performance, cash vs credit and best sellers for the selected period."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button asChild size="sm" className="h-8">
              <Link href="/sales/new">
                <Plus /> New sale
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Net sales revenue" icon={Receipt} emphasis="primary" value={<Money value={current.netRevenue} decimals={0} />} delta={percentChange(current.netRevenue, previous.netRevenue)} hint="After discounts and returns, before tax" />
        <StatCard label="Invoices" icon={ReceiptText} value={current.invoiceCount} delta={percentChange(current.invoiceCount, previous.invoiceCount)} hint={<>Average bill <Money value={avg} decimals={0} /></>} href="/sales/invoices" />
        <StatCard label="Cash at counter / on khata" icon={Wallet} value={<span><Money value={split.cash} decimals={0} /></span>} hint={<>On khata: <Money value={split.credit} decimals={0} /> ({split.total ? Math.round((split.credit / split.total) * 100) : 0}%)</>} />
        <StatCard label="Returns" icon={Undo2} emphasis="warning" value={<Money value={returnsValue} decimals={0} />} hint={`${returns.length} return${returns.length === 1 ? "" : "s"} in period`} href="/sales/returns" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard title="Sales trend" description="Invoiced value (goods and machine services)" className="xl:col-span-2">
          {series.length ? (
            <TrendChart data={series} xKey="label" stacked series={[{ key: "goods", label: "Goods" }, { key: "machine", label: "Machine services", color: "var(--chart-3)" }]} />
          ) : (
            <EmptyState title="No sales in this period" />
          )}
        </SectionCard>
        <SectionCard title="Sales by category">
          {byCategory.length ? <DonutChart data={byCategory} height={280} /> : <EmptyState title="No sales in this period" />}
        </SectionCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SectionCard title="Best-selling products" description="By net sales value" action={<Button asChild variant="ghost" size="sm"><Link href="/reports/sales">Sales report <ArrowRight /></Link></Button>}>
          {products.length ? <RankingChart data={products.map((p) => ({ name: p.product.name, value: p.revenue }))} height={300} /> : <EmptyState title="No sales in this period" />}
        </SectionCard>
        <SectionCard title="Top customers" description="Invoiced in period · current khata balance" contentClassName="p-0">
          {customers.length === 0 ? (
            <EmptyState title="No credit customers billed in this period" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Customer</TableHead>
                  <TableHead className="text-end">Bills</TableHead>
                  <TableHead className="text-end">Invoiced</TableHead>
                  <TableHead className="pe-4 text-end">Balance now</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {customers.map((c) => (
                  <TableRow key={c.customer.id}>
                    <TableCell className="ps-4">
                      <Link href={`/customers/${c.customer.id}`} className="font-medium hover:text-primary hover:underline">
                        {c.customer.businessName}
                      </Link>
                    </TableCell>
                    <TableCell className="num text-end">{c.count}</TableCell>
                    <TableCell className="text-end"><Money value={c.value} decimals={0} /></TableCell>
                    <TableCell className="pe-4 text-end"><Money value={c.balance} decimals={0} className={c.balance > 0 ? "text-destructive" : ""} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard title="Salesperson performance" className="xl:col-span-2" contentClassName="p-0">
          {people.length === 0 ? (
            <EmptyState title="No sales in this period" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Salesperson</TableHead>
                  <TableHead className="text-end">Invoices</TableHead>
                  <TableHead className="text-end">Sales value</TableHead>
                  <TableHead className="pe-4 text-end">Gross profit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((p) => (
                  <TableRow key={p.employee?.id ?? "unknown"}>
                    <TableCell className="ps-4 font-medium">{p.employee?.name ?? "Unknown"}</TableCell>
                    <TableCell className="num text-end">{p.count}</TableCell>
                    <TableCell className="text-end"><Money value={p.value} decimals={0} /></TableCell>
                    <TableCell className="pe-4 text-end"><Money value={p.profit} decimals={0} colorize /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>
        <SectionCard title="Quick actions">
          <div className="grid gap-2">
            <QuickLink href="/sales/new" icon={Plus} label="New sale (F2)" />
            <QuickLink href="/sales/invoices" icon={ReceiptText} label="Find an invoice" />
            <QuickLink href="/sales/returns" icon={Undo2} label="Record a return" />
            <QuickLink href="/customers/outstanding" icon={HandCoins} label="Collect outstanding balances" />
          </div>
        </SectionCard>
      </div>
    </>
  );
}

function QuickLink({ href, icon: Icon, label }: { href: string; icon: typeof Plus; label: string }) {
  return (
    <Button asChild variant="outline" className="justify-start">
      <Link href={href}>
        <Icon /> {label}
        <ArrowRight className="ms-auto opacity-50" />
      </Link>
    </Button>
  );
}
