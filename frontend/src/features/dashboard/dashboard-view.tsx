"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, BookUser, CalendarDays, FileText, HandCoins, TrendingUp, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TrendChart } from "@/components/charts/charts";
import { SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, percentChange } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY, addMonths, endOfMonth, resolvePreset } from "@/lib/domain/dates";
import { customerAccountSummary, monthlyFinance, periodFinance, receivablesTotals, type PeriodFinance } from "@/lib/domain/finance";
import { formatDate } from "@/lib/domain/format";
import { round2 } from "@/lib/domain/money";
import { BillStatusBadge, billRow } from "@/features/bills/bill-rows";

/**
 * The owner's financial overview. Three questions, in order:
 *  1. Who owes us, and how much?              (customer khata)
 *  2. What bills are recorded, are they paid?  (bills)
 *  3. How is the business doing?              (billed vs revenue vs received)
 * Billed, revenue and received are deliberately shown as separate figures (see lib/domain/finance.ts).
 */
export function DashboardView() {
  const { state, derived } = useData();
  const today = DEMO_TODAY;
  const year = today.slice(0, 4);

  const periods = useMemo(() => {
    const lastYearToDate = { from: `${Number(year) - 1}-01-01`, to: `${Number(year) - 1}${today.slice(4)}` };
    return {
      today: periodFinance(state, derived.journal, resolvePreset("today")),
      month: periodFinance(state, derived.journal, resolvePreset("this_month")),
      year: periodFinance(state, derived.journal, resolvePreset("this_year")),
      all: periodFinance(state, derived.journal, resolvePreset("all")),
      lastYearToDate: periodFinance(state, derived.journal, lastYearToDate),
      prevMonth: periodFinance(state, derived.journal, sameDaysLastMonth(today)),
    };
  }, [state, derived.journal, today, year]);
  const dues = useMemo(() => receivablesTotals(derived.receivables), [derived.receivables]);
  const monthly = useMemo(() => monthlyFinance(state, derived.journal, today, 12), [state, derived.journal, today]);

  const topOwing = useMemo(
    () =>
      state.customers
        .filter((c) => !c.isWalkIn)
        .map((c) => ({ customer: c, pos: derived.receivables.byCustomer.get(c.id) }))
        .filter((r) => (r.pos?.balance ?? 0) > 0.5)
        .sort((a, b) => (b.pos?.balance ?? 0) - (a.pos?.balance ?? 0))
        .slice(0, 7)
        .map((r) => ({ ...r, account: customerAccountSummary(state, r.customer.id) })),
    [state, derived.receivables],
  );
  const recentBills = useMemo(
    () =>
      state.salesInvoices
        .filter((i) => i.status !== "DRAFT")
        .sort((a, b) => (a.date === b.date ? b.number.localeCompare(a.number) : b.date.localeCompare(a.date)))
        .slice(0, 7)
        .map((i) => billRow(state, derived, i)),
    [state, derived],
  );

  const yearDelta = periods.lastYearToDate.revenue > 0 ? percentChange(periods.year.revenue, periods.lastYearToDate.revenue) : null;
  const receivedDelta = periods.lastYearToDate.netReceived > 0 ? percentChange(periods.year.netReceived, periods.lastYearToDate.netReceived) : null;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Your shop's financial record book. Figures up to ${formatDate(today)}.`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/customers/outstanding">
                <Users /> Who owes us
              </Link>
            </Button>
            <Button asChild>
              <Link href="/bills">
                <FileText /> Find a bill
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          featured
          label="Customers owe us"
          icon={BookUser}
          value={<Money value={dues.owed} decimals={0} />}
          hint={`${dues.owingCustomers} customers${dues.over90 > 0 ? ` · Rs ${Math.round(dues.over90).toLocaleString("en-US")} over 90 days` : ""}`}
          href="/customers/outstanding"
        />
        <StatCard
          label={`Revenue ${year}`}
          icon={TrendingUp}
          emphasis="primary"
          value={<Money value={periods.year.revenue} decimals={0} />}
          delta={yearDelta}
          hint={yearDelta != null ? "vs same dates last year" : "Net sales, excl. tax and returns"}
          href="/accounts/financial-reports"
        />
        <StatCard
          label={`Received ${year}`}
          icon={HandCoins}
          emphasis="success"
          value={<Money value={periods.year.netReceived} decimals={0} />}
          delta={receivedDelta}
          hint={receivedDelta != null ? "vs same dates last year" : "Money actually collected"}
          href="/sales/payments"
        />
        <StatCard
          label="Revenue this month"
          icon={CalendarDays}
          emphasis="warning"
          value={<Money value={periods.month.revenue} decimals={0} />}
          delta={periods.prevMonth.revenue > 0 ? percentChange(periods.month.revenue, periods.prevMonth.revenue) : null}
          hint={`${periods.month.billCount} bills · vs same days last month`}
          href="/bills"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
        <SectionCard title="Billed, revenue and received" description="Three separate figures. They are not expected to match." className="xl:col-span-3" contentClassName="p-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Period</TableHead>
                <TableHead className="text-end">Billed</TableHead>
                <TableHead className="text-end">Revenue</TableHead>
                <TableHead className="text-end">Received</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <PeriodRow label="Today" sub={formatDate(today)} f={periods.today} />
              <PeriodRow label="This month" sub={`From ${formatDate(`${today.slice(0, 7)}-01`)}`} f={periods.month} />
              <PeriodRow label="This year" sub={`From 1 Jan ${year}`} f={periods.year} />
              <PeriodRow label="All records" sub="Everything recorded" f={periods.all} strong />
            </TableBody>
          </Table>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-border/70 px-5 py-4 text-xs text-muted-foreground sm:grid-cols-3">
            <Definition term="Billed">Full value of bills recorded, including tax and charges. Cancelled bills are left out.</Definition>
            <Definition term="Revenue">Sales income in the accounts: bill value without sales tax, minus returns and discounts.</Definition>
            <Definition term="Received">Money that actually came in from customers, by payment date, less refunds.</Definition>
          </dl>
        </SectionCard>

        <SectionCard title="Money still to come in" description="From customer khata, as of today" className="xl:col-span-2" contentClassName="px-5 pt-0 pb-5">
          <ul className="divide-y divide-border/70 text-sm">
            <Figure label="Customers owe us" detail={`${dues.owingCustomers} customers with a balance due`} value={<Money value={dues.owed} decimals={0} className="text-destructive" />} href="/customers/outstanding" />
            <Figure label="Pending on bills" detail={`${dues.pendingBills} bills partly paid or unpaid`} value={<Money value={dues.pendingOnBills} decimals={0} />} href="/bills" />
            <Figure label="Older than 90 days" detail="Follow these up first" value={<Money value={dues.over90} decimals={0} className={dues.over90 > 0 ? "text-destructive" : ""} />} href="/accounts/receivables" />
            <Figure label="Advances we hold" detail="Customers who paid ahead" value={<Money value={dues.advances} decimals={0} />} href="/customers" />
          </ul>
          {round2(dues.owed - dues.pendingOnBills) > 0.5 && (
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Customers owe Rs {Math.round(dues.owed - dues.pendingOnBills).toLocaleString("en-US")} more than is pending on bills: opening balances brought forward from before these records.
            </p>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Monthly revenue and money received" description="Last 12 months. The current month is highlighted and runs to today." className="mt-4">
        <TrendChart
          data={monthly}
          xKey="month"
          highlightLast
          height={290}
          series={[
            { key: "revenue", label: "Revenue" },
            { key: "received", label: "Received", color: "var(--chart-3)", type: "line" },
          ]}
        />
      </SectionCard>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
        <SectionCard
          title="Who owes us most"
          description="Customer-wise summary, all records"
          className="xl:col-span-3"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href="/customers/outstanding">
                All balances <ArrowRight className="rtl:rotate-180" />
              </Link>
            </Button>
          }
          contentClassName="p-0"
        >
          {topOwing.length === 0 ? (
            <EmptyState title="No customer owes anything" className="py-8" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Customer</TableHead>
                  <TableHead className="hidden text-end md:table-cell">Billed</TableHead>
                  <TableHead className="hidden text-end md:table-cell">Received</TableHead>
                  <TableHead className="text-end">Balance due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {topOwing.map(({ customer, pos, account }) => (
                  <TableRow key={customer.id}>
                    <TableCell className="max-w-[240px]">
                      <Link href={`/customers/${customer.id}`} className="block truncate font-medium hover:text-primary hover:underline">
                        {customer.businessName}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">
                        {pos?.aging.over90 ? `Rs ${Math.round(pos.aging.over90).toLocaleString("en-US")} over 90 days` : account.lastPaymentDate ? `Last paid ${formatDate(account.lastPaymentDate)}` : "No payment yet"}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-end text-muted-foreground md:table-cell">
                      <Money value={account.billed} decimals={0} />
                    </TableCell>
                    <TableCell className="hidden text-end text-muted-foreground md:table-cell">
                      <Money value={account.received - account.refunds} decimals={0} />
                    </TableCell>
                    <TableCell className="text-end font-semibold text-destructive">
                      <Money value={pos?.balance ?? 0} decimals={0} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionCard>

        <SectionCard
          title="Latest bills"
          className="xl:col-span-2"
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href="/bills">
                All bills <ArrowRight className="rtl:rotate-180" />
              </Link>
            </Button>
          }
          contentClassName="px-2 pt-0 pb-2"
        >
          <ul className="space-y-0.5">
            {recentBills.map((r) => (
              <li key={r.invoice.id}>
                <Link href={`/bills/${r.invoice.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-muted/70">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{r.invoice.customerName}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      <span className="num">{r.invoice.number}</span> · {formatDate(r.invoice.date)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Money value={r.total} decimals={0} className="text-sm font-semibold" />
                    <BillStatusBadge state={r.state} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>

      <p className="mt-5 text-center text-xs text-muted-foreground">
        Fictional sample data for demonstration. None of these figures are real business records, and nothing is saved to a server yet.
      </p>
    </>
  );
}

/** 1st of last month up to the same day-of-month as `today` (clamped to that month's end). */
function sameDaysLastMonth(today: string) {
  const from = addMonths(today, -1);
  const sameDay = `${from.slice(0, 7)}-${today.slice(8)}`;
  const last = endOfMonth(from);
  return { from, to: sameDay < last ? sameDay : last };
}

function PeriodRow({ label, sub, f, strong }: { label: string; sub: string; f: PeriodFinance; strong?: boolean }) {
  return (
    <TableRow className={strong ? "bg-muted/40 font-semibold" : undefined}>
      <TableCell>
        <span className="block font-medium">{label}</span>
        <span className="block text-xs font-normal text-muted-foreground">
          {sub} · {f.billCount.toLocaleString("en-US")} bill{f.billCount === 1 ? "" : "s"}
        </span>
      </TableCell>
      <TableCell className="text-end">
        <Money value={f.billed} decimals={0} />
      </TableCell>
      <TableCell className="text-end">
        <Money value={f.revenue} decimals={0} className="text-primary" />
      </TableCell>
      <TableCell className="text-end">
        <Money value={f.netReceived} decimals={0} className="text-success" />
      </TableCell>
    </TableRow>
  );
}

function Definition({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-foreground">{term}</dt>
      <dd className="mt-0.5 leading-relaxed">{children}</dd>
    </div>
  );
}

function Figure({ label, detail, value, href }: { label: string; detail: string; value: React.ReactNode; href: string }) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-3 py-3">
        <span className="min-w-0 flex-1">
          <span className="block font-medium group-hover:text-primary">{label}</span>
          <span className="block truncate text-xs text-muted-foreground">{detail}</span>
        </span>
        <span className="shrink-0 font-semibold">{value}</span>
      </Link>
    </li>
  );
}
