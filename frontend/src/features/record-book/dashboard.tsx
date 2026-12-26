"use client";

import Link from "next/link";
import { ArrowRight, BookUser, CalendarDays, FileText, HandCoins, Plus, TrendingUp, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TrendChart } from "@/components/charts/charts";
import { SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/states";
import { DashboardLoader, useLoaderGate } from "@/components/shared/page-loader";
import { rs } from "@/lib/api/money";
import { useCan, useSession } from "@/lib/api/session";
import { useApi } from "@/lib/api/use-api";
import type { Dashboard, PeriodFigures } from "@/lib/api/types";
import { monthLabel } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { BillStateBadge, Loaded } from "./common";
import { RecordPaymentDialog } from "./payments";
import { BackupStatusBanner } from "./backups";
import { tr } from "@/lib/i18n";

/**
 * The owner's overview of the real record book. Every figure comes from the journal on
 * the server, so it always agrees with the khata and the bills:
 *  billed = bills recorded (net of cancellations) · revenue = income accounts · received = money in.
 */
export function DashboardView() {
  const canSeeFigures = useCan("accounts.view");
  const { session } = useSession();
  const userName = session.status === "signed-in" ? session.user.fullName : "";
  const state = useApi<Dashboard>(canSeeFigures ? "/reports/dashboard" : null);
  const canBill = useCan("bills.create");
  const canPay = useCan("payments.create");
  // Show the progress screen for a moment even when the figures come back instantly.
  const loader = useLoaderGate(state.data !== undefined || !!state.error);

  const actions = (
    <>
      {canPay && <RecordPaymentDialog trigger={<Button variant="outline"><HandCoins /> {tr("Record payment")}</Button>} />}
      {canBill && (
        <Button asChild>
          <Link href="/bills/new"><Plus /> {tr("Record a bill")}</Link>
        </Button>
      )}
    </>
  );

  if (!canSeeFigures) {
    return (
      <>
        <PageHeader title={tr(userName ? `Welcome, ${userName}` : "Welcome")} description={tr("Record bills and payments as they happen at the counter.")} actions={actions} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard label={tr("Bills")} icon={FileText} value="Find a bill" hint={tr("Search by bill or book number")} href="/bills" />
          <StatCard label={tr("Customer khata")} icon={BookUser} value="Customers" hint={tr("Balances and statements")} href="/customers" />
          <StatCard label={tr("Payments")} icon={HandCoins} value="Received" hint={tr("Payments recorded")} href="/sales/payments" />
        </div>
      </>
    );
  }

  if (loader.showing && !state.error) return <DashboardLoader done={loader.finishing} />;

  return (
    <Loaded state={state}>
      {(d) => {
        const year = d.today.slice(0, 4);
        const owed = rs(d.receivables.owed);
        const pendingOnBills = rs(d.receivables.pendingOnBills);
        const monthly = d.monthly.map((m) => ({ month: monthLabel(m.month), billed: rs(m.billed), revenue: rs(m.revenue), received: rs(m.received) }));
        const empty = d.periods.all.billCount === 0 && rs(d.periods.all.received) === 0 && owed === 0;
        return (
          <>
            <PageHeader title={tr("Dashboard")} description={tr(`Your shop's financial record book. Figures up to ${formatDate(d.today)}.`)} actions={actions} />
            <BackupStatusBanner />
            {empty && (
              <SectionCard className="mb-4">
                <EmptyState
                  icon={BookUser}
                  title={tr("The record book is empty")}
                  description={tr("Start by adding your khata customers (with the balances from the paper khata), then record each day's bills and payments. Figures appear here as you go.")}
                  action={<Button asChild size="sm"><Link href="/customers/new"><Plus /> {tr("Add the first customer")}</Link></Button>}
                />
              </SectionCard>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard featured label={tr("Customers owe us")} icon={BookUser} value={<Money value={owed} decimals={0} />} hint={tr(`${d.receivables.owingCustomers} customers`)} href="/customers/outstanding" />
              <StatCard label={tr(`Billed ${year}`)} icon={FileText} emphasis="primary" value={<Money value={rs(d.periods.year.billed)} decimals={0} />} hint={tr(`${d.periods.year.billCount} bills`)} href="/bills" />
              <StatCard label={tr(`Received ${year}`)} icon={HandCoins} emphasis="success" value={<Money value={rs(d.periods.year.received)} decimals={0} />} hint={tr("Money actually collected")} href="/sales/payments" />
              <StatCard label={tr("Received this month")} icon={CalendarDays} emphasis="warning" value={<Money value={rs(d.periods.month.received)} decimals={0} />} hint={tr(`${d.periods.month.billCount} bills this month`)} href="/sales/payments" />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
              <SectionCard title={tr("Billed, revenue and received")} description={tr("Three separate figures. They are not expected to match.")} className="xl:col-span-3" contentClassName="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>{tr("Period")}</TableHead>
                      <TableHead className="text-end">{tr("Billed")}</TableHead>
                      <TableHead className="text-end">{tr("Revenue")}</TableHead>
                      <TableHead className="text-end">{tr("Received")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <PeriodRow label={tr("Today")} sub={formatDate(d.today)} f={d.periods.today} />
                    <PeriodRow label={tr("This month")} sub={`From ${formatDate(`${d.today.slice(0, 7)}-01`)}`} f={d.periods.month} />
                    <PeriodRow label={tr("This year")} sub={`From 1 Jan ${year}`} f={d.periods.year} />
                    <PeriodRow label={tr("All records")} sub={tr("Everything recorded")} f={d.periods.all} strong />
                  </TableBody>
                </Table>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-border/70 px-3.5 py-3.5 text-xs text-muted-foreground sm:grid-cols-3 sm:px-5 sm:py-4">
                  <Definition term="Billed">{tr("Full value of the bills recorded, including charges and after discount. Cancelled bills are left out.")}</Definition>
                  <Definition term="Revenue">{tr("Sales income in the accounts: items plus charges, minus discounts.")}</Definition>
                  <Definition term="Received">{tr("Money that actually came in from customers, by payment date. Reversed payments are left out.")}</Definition>
                </dl>
              </SectionCard>

              <SectionCard title={tr("Money still to come in")} description={tr("From the customer khata, as of today")} className="xl:col-span-2" contentClassName="px-3.5 pt-0 pb-4 sm:px-5 sm:pb-5">
                <ul className="divide-y divide-border/70 text-sm">
                  <Figure label={tr("Customers owe us")} detail={`${d.receivables.owingCustomers} customers with a balance due`} value={<Money value={owed} decimals={0} className="text-destructive" />} href="/customers/outstanding" />
                  <Figure label={tr("Pending on bills")} detail={`${d.receivables.pendingBills} bills partly paid or unpaid`} value={<Money value={pendingOnBills} decimals={0} />} href="/bills" />
                  <Figure label={tr("Advances we hold")} detail="Customers who paid ahead" value={<Money value={rs(d.receivables.advances)} decimals={0} />} href="/customers" />
                </ul>
                {owed - rs(d.receivables.advances) - pendingOnBills > 0.5 && (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {tr("The difference between what customers owe and what is pending on bills is mostly opening balances brought forward from the paper khata.")}
                  </p>
                )}
              </SectionCard>
            </div>

            <SectionCard title={tr("Monthly billed and money received")} description={tr("Last 12 months. The current month runs to today.")} className="mt-4">
              <TrendChart data={monthly} xKey="month" pixel height={300} series={[{ key: "billed", label: "Billed", color: "var(--chart-1)" }, { key: "received", label: "Received", color: "var(--chart-2)" }]} />
            </SectionCard>

            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
              <SectionCard title={tr("Who owes us most")} className="xl:col-span-3" action={<Button asChild variant="ghost" size="sm"><Link href="/customers/outstanding">{tr("All balances")} <ArrowRight className="rtl:rotate-180" /></Link></Button>} contentClassName="p-0">
                {d.topOwing.length === 0 ? (
                  <EmptyState icon={Users} title={tr("No customer owes anything")} className="py-8" />
                ) : (
                  <Table>
                    <TableBody>
                      {d.topOwing.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="max-w-[170px] sm:max-w-[260px]">
                            <Link href={`/customers/${c.id}`} className="block truncate font-medium hover:text-primary hover:underline">{tr(c.name)}</Link>
                            <span className="num block text-xs text-muted-foreground">{tr(c.code)}</span>
                          </TableCell>
                          <TableCell className="text-end font-semibold text-destructive"><Money value={rs(c.balance)} decimals={0} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </SectionCard>
              <SectionCard title={tr("Latest bills")} className="xl:col-span-2" action={<Button asChild variant="ghost" size="sm"><Link href="/bills">{tr("All bills")} <ArrowRight className="rtl:rotate-180" /></Link></Button>} contentClassName="px-2 pt-0 pb-2">
                {d.latestBills.length === 0 ? (
                  <EmptyState icon={TrendingUp} title={tr("No bills recorded yet")} className="py-8" />
                ) : (
                  <ul className="space-y-0.5">
                    {d.latestBills.map((b) => (
                      <li key={b.id}>
                        <Link href={`/bills/${b.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-muted/70">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{tr(b.customerName)}</span>
                            <span className="block truncate text-xs text-muted-foreground"><span className="num">{tr(b.number)}</span> · {tr(formatDate(b.date))}</span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-1">
                            <Money value={rs(b.total)} decimals={0} className="text-sm font-semibold" />
                            <BillStateBadge state={b.paymentState} />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </SectionCard>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}

function PeriodRow({ label, sub, f, strong }: { label: string; sub: string; f: PeriodFigures; strong?: boolean }) {
  return (
    <TableRow className={strong ? "bg-muted/40 font-semibold" : undefined}>
      <TableCell>
        <span className="block font-medium">{tr(label)}</span>
        <span className="block text-xs font-normal text-muted-foreground">{tr(sub)} · {tr(`${f.billCount.toLocaleString("en-US")} ${f.billCount === 1 ? "bill" : "bills"}`)}</span>
      </TableCell>
      <TableCell className="text-end"><Money value={rs(f.billed)} decimals={0} /></TableCell>
      <TableCell className="text-end"><Money value={rs(f.revenue)} decimals={0} className="text-primary" /></TableCell>
      <TableCell className="text-end"><Money value={rs(f.received)} decimals={0} className="text-success" /></TableCell>
    </TableRow>
  );
}

function Definition({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-foreground">{tr(term)}</dt>
      <dd className="mt-0.5 leading-relaxed">{children}</dd>
    </div>
  );
}

function Figure({ label, detail, value, href }: { label: string; detail: string; value: React.ReactNode; href: string }) {
  return (
    <li>
      <Link href={href} className="group flex items-center gap-3 py-3">
        <span className="min-w-0 flex-1">
          <span className="block font-medium group-hover:text-primary">{tr(label)}</span>
          <span className="block truncate text-xs text-muted-foreground">{tr(detail)}</span>
        </span>
        <span className="shrink-0 font-semibold">{value}</span>
      </Link>
    </li>
  );
}
