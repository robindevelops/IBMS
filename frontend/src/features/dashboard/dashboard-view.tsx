"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Boxes, ChevronRight, Cog, Landmark, Receipt, Scale, Truck, Users, Wallet, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TrendChart } from "@/components/charts/charts";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { SectionCard } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, percentChange } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { cashAndBank, compareMetrics, invoiceRow, lowStockProducts, monthlySeries, topProducts } from "@/lib/data/selectors";
import { DATE_PRESET_LABELS } from "@/lib/domain/dates";
import { UNIT_LABELS, formatCompactMoney, formatDate } from "@/lib/domain/format";
import { jobCharge } from "@/lib/domain/machines";
import { cn } from "@/lib/utils";

/**
 * Owner's dashboard: only the figures checked every day. Everything else lives on
 * its module's overview (Sales, Purchases, Expenses, Machines, Accounts…).
 */
export function DashboardView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const range = filter.range;

  const { current, previous } = useMemo(() => compareMetrics(state, derived, range), [state, derived, range]);
  const money = useMemo(() => cashAndBank(state, derived, range.to), [state, derived, range.to]);
  const low = useMemo(() => lowStockProducts(state, derived), [state, derived]);
  const monthly = useMemo(() => monthlySeries(state, derived, range.to, 6), [state, derived, range.to]);
  const top = useMemo(() => topProducts(state, derived, range, 5), [state, derived, range]);
  const recentInvoices = useMemo(
    () =>
      [...state.salesInvoices]
        .sort((a, b) => (a.date === b.date ? b.number.localeCompare(a.number) : b.date.localeCompare(a.date)))
        .slice(0, 6)
        .map((i) => invoiceRow(i, derived)),
    [state.salesInvoices, derived],
  );
  const overdue = useMemo(() => {
    let amount = 0;
    let customers = 0;
    for (const p of derived.receivables.byCustomer.values()) {
      if (p.aging.over90 > 0) {
        amount += p.aging.over90;
        customers += 1;
      }
    }
    return { amount, customers };
  }, [derived.receivables]);
  const unbilled = useMemo(() => {
    const jobs = state.machineJobs.filter((j) => j.status === "COMPLETED");
    return { count: jobs.length, amount: jobs.reduce((s, j) => s + jobCharge(j), 0) };
  }, [state.machineJobs]);

  const periodName = filter.preset === "custom" ? "the selected period" : DATE_PRESET_LABELS[filter.preset].toLowerCase();
  const margin = current.netRevenue ? (current.grossProfit / current.netRevenue) * 100 : 0;
  const outOfStock = low.filter((l) => l.qty <= 0).length;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Your business at a glance for ${periodName}.`}
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button asChild>
              <Link href="/sales/new">
                <Receipt />
                New sale
              </Link>
            </Button>
          </>
        }
      />

      {/* The four figures that matter most */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          featured
          label="Sales revenue"
          icon={Receipt}
          value={<Money value={current.netRevenue} decimals={0} />}
          delta={percentChange(current.netRevenue, previous.netRevenue)}
          hint={`${current.invoiceCount} invoices`}
          href="/sales/invoices"
        />
        <StatCard
          label="Net profit"
          icon={Scale}
          emphasis={current.netProfit >= 0 ? "success" : "danger"}
          value={<Money value={current.netProfit} decimals={0} colorize />}
          delta={percentChange(current.netProfit, previous.netProfit)}
          hint={`Gross ${formatCompactMoney(current.grossProfit)} · ${margin.toFixed(1)}% margin`}
          href="/accounts/financial-reports"
        />
        <StatCard
          label="Cash & bank"
          icon={Wallet}
          emphasis="primary"
          value={<Money value={money.cash + money.bank} decimals={0} />}
          hint={`Cash ${formatCompactMoney(money.cash)} · Bank ${formatCompactMoney(money.bank)}`}
          href="/accounts/cash"
        />
        <StatCard
          label="Customers owe us"
          icon={Users}
          emphasis="warning"
          value={<Money value={derived.receivables.total} decimals={0} />}
          hint="Outstanding khata, all customers"
          href="/customers/outstanding"
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <SectionCard title="Sales and gross profit" description="Last 6 months · the current month is highlighted" className="xl:col-span-2">
          <TrendChart
            data={monthly}
            xKey="month"
            highlightLast
            height={290}
            series={[
              { key: "revenue", label: "Revenue" },
              { key: "grossProfit", label: "Gross profit", color: "var(--chart-2)", type: "line" },
            ]}
          />
        </SectionCard>

        <SectionCard title="Needs attention" description="Items to follow up today" contentClassName="px-2 pt-0 pb-2">
          <ul className="space-y-0.5">
            <AttentionItem
              icon={Users}
              tone="danger"
              label="Overdue khata"
              detail={overdue.customers ? `90+ days · ${overdue.customers} customers` : "Nobody is 90+ days overdue"}
              value={<Money value={overdue.amount} decimals={0} />}
              href="/accounts/receivables"
            />
            <AttentionItem
              icon={Truck}
              tone="neutral"
              label="We owe suppliers"
              detail="Supplier balances due"
              value={<Money value={derived.payables.total} decimals={0} />}
              href="/suppliers/outstanding"
            />
            <AttentionItem
              icon={Boxes}
              tone="warning"
              label="Low or out of stock"
              detail={outOfStock ? `${outOfStock} out of stock` : "At or below minimum"}
              value={<span className="num">{low.length} items</span>}
              href="/inventory/low-stock"
            />
            <AttentionItem
              icon={Cog}
              tone="primary"
              label="Jobs to invoice"
              detail={`${unbilled.count} press jobs not billed`}
              value={<Money value={unbilled.amount} decimals={0} />}
              href="/machines/jobs/completed"
            />
            <AttentionItem
              icon={Landmark}
              tone="success"
              label="Cash received"
              detail={`Collected ${periodName === "the selected period" ? "in the period" : periodName}`}
              value={<Money value={current.receipts} decimals={0} />}
              href="/sales/payments"
            />
          </ul>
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
              <TableRow className="hover:bg-transparent">
                <TableHead>Invoice</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="hidden md:table-cell">Date</TableHead>
                <TableHead className="text-end">Total</TableHead>
                <TableHead className="text-end">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentInvoices.map((r) => (
                <TableRow key={r.invoice.id}>
                  <TableCell>
                    <Link href={`/sales/invoices/${r.invoice.id}`} className="num font-medium text-primary hover:underline">
                      {r.invoice.number}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-[220px] truncate">{r.invoice.customerName}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{formatDate(r.invoice.date)}</TableCell>
                  <TableCell className="text-end font-medium">
                    <Money value={r.total} decimals={0} />
                  </TableCell>
                  <TableCell className="text-end">
                    <StatusBadge status={r.paymentState} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </SectionCard>

        <SectionCard
          title="Top products"
          description={`By revenue, ${periodName}`}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href="/reports/sales">
                Report <ArrowRight className="rtl:rotate-180" />
              </Link>
            </Button>
          }
          contentClassName="px-5 pt-1 pb-4"
        >
          {top.length === 0 ? (
            <EmptyState title="No sales in this period" className="py-8" />
          ) : (
            <ol className="space-y-3.5">
              {top.map((t, i) => {
                const share = top[0].revenue ? (t.revenue / top[0].revenue) * 100 : 0;
                return (
                  <li key={t.product.id}>
                    <div className="flex items-baseline gap-3">
                      <span className="num w-4 shrink-0 text-xs font-semibold text-muted-foreground">{i + 1}</span>
                      <Link href={`/inventory/products/${t.product.id}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:text-primary">
                        {t.product.name}
                      </Link>
                      <Money value={t.revenue} decimals={0} className="text-sm font-semibold" />
                    </div>
                    <div className="mt-1.5 flex items-center gap-3 ps-7">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-chart-1" style={{ width: `${share}%` }} />
                      </div>
                      <Qty value={t.qty} unit={UNIT_LABELS[t.product.stockUnit]} className="w-20 text-end text-xs text-muted-foreground" />
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </SectionCard>
      </div>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        Fictional demo data up to {formatDate(range.to)}. Profit uses the moving-average cost at the time of each sale; cash received is shown apart from revenue because credit sales bring in no
        cash on the day.
      </p>
    </>
  );
}

const ATTENTION_TONE = {
  danger: "bg-[oklch(0.95_0.03_25)] text-destructive",
  warning: "bg-[oklch(0.96_0.04_65)] text-[oklch(0.62_0.16_55)]",
  primary: "bg-[oklch(0.95_0.035_290)] text-primary",
  success: "bg-[oklch(0.95_0.045_150)] text-[oklch(0.5_0.13_150)]",
  neutral: "bg-[oklch(0.95_0.04_205)] text-[oklch(0.52_0.1_210)]",
} as const;

function AttentionItem({
  icon: Icon,
  tone,
  label,
  detail,
  value,
  href,
}: {
  icon: LucideIcon;
  tone: keyof typeof ATTENTION_TONE;
  label: string;
  detail: string;
  value: React.ReactNode;
  href: string;
}) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted/70">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", ATTENTION_TONE[tone])}>
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{label}</span>
          <span className="block truncate text-xs text-muted-foreground">{detail}</span>
        </span>
        <span className="shrink-0 text-end text-sm font-semibold">{value}</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground rtl:rotate-180" />
      </Link>
    </li>
  );
}
