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
import { rs } from "@/lib/api/money";
import { useCan, useSession } from "@/lib/api/session";
import { useApi } from "@/lib/api/use-api";
import type { Dashboard, PeriodFigures } from "@/lib/api/types";
import { monthLabel } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { BillStateBadge, Loaded } from "./common";
import { RecordPaymentDialog } from "./payments";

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

  const actions = (
    <>
      {canPay && <RecordPaymentDialog trigger={<Button variant="outline"><HandCoins /> Record payment</Button>} />}
      {canBill && (
        <Button asChild>
          <Link href="/bills/new"><Plus /> Record a bill</Link>
        </Button>
      )}
    </>
  );

  if (!canSeeFigures) {
    return (
      <>
        <PageHeader title={userName ? `Welcome, ${userName}` : "Welcome"} description="Record bills and payments as they happen at the counter." actions={actions} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard label="Bills" icon={FileText} value="Find a bill" hint="Search by bill or book number" href="/bills" />
          <StatCard label="Customer khata" icon={BookUser} value="Customers" hint="Balances and statements" href="/customers" />
          <StatCard label="Payments" icon={HandCoins} value="Received" hint="Payments recorded" href="/sales/payments" />
        </div>
      </>
    );
  }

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
            <PageHeader title="Dashboard" description={`Your shop's financial record book. Figures up to ${formatDate(d.today)}.`} actions={actions} />
            {empty && (
              <SectionCard className="mb-4">
                <EmptyState
                  icon={BookUser}
                  title="The record book is empty"
                  description="Start by adding your khata customers (with the balances from the paper khata), then record each day's bills and payments. Figures appear here as you go."
                  action={<Button asChild size="sm"><Link href="/customers/new"><Plus /> Add the first customer</Link></Button>}
                />
              </SectionCard>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard featured label="Customers owe us" icon={BookUser} value={<Money value={owed} decimals={0} />} hint={`${d.receivables.owingCustomers} customers`} href="/customers/outstanding" />
              <StatCard label={`Billed ${year}`} icon={FileText} emphasis="primary" value={<Money value={rs(d.periods.year.billed)} decimals={0} />} hint={`${d.periods.year.billCount} bills`} href="/bills" />
              <StatCard label={`Received ${year}`} icon={HandCoins} emphasis="success" value={<Money value={rs(d.periods.year.received)} decimals={0} />} hint="Money actually collected" href="/sales/payments" />
              <StatCard label="Received this month" icon={CalendarDays} emphasis="warning" value={<Money value={rs(d.periods.month.received)} decimals={0} />} hint={`${d.periods.month.billCount} bills this month`} href="/sales/payments" />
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
                    <PeriodRow label="Today" sub={formatDate(d.today)} f={d.periods.today} />
                    <PeriodRow label="This month" sub={`From ${formatDate(`${d.today.slice(0, 7)}-01`)}`} f={d.periods.month} />
                    <PeriodRow label="This year" sub={`From 1 Jan ${year}`} f={d.periods.year} />
                    <PeriodRow label="All records" sub="Everything recorded" f={d.periods.all} strong />
                  </TableBody>
                </Table>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-t border-border/70 px-5 py-4 text-xs text-muted-foreground sm:grid-cols-3">
                  <Definition term="Billed">Full value of the bills recorded, including charges and after discount. Cancelled bills are left out.</Definition>
                  <Definition term="Revenue">Sales income in the accounts: items plus charges, minus discounts.</Definition>
                  <Definition term="Received">Money that actually came in from customers, by payment date. Reversed payments are left out.</Definition>
                </dl>
              </SectionCard>

              <SectionCard title="Money still to come in" description="From the customer khata, as of today" className="xl:col-span-2" contentClassName="px-5 pt-0 pb-5">
                <ul className="divide-y divide-border/70 text-sm">
                  <Figure label="Customers owe us" detail={`${d.receivables.owingCustomers} customers with a balance due`} value={<Money value={owed} decimals={0} className="text-destructive" />} href="/customers/outstanding" />
                  <Figure label="Pending on bills" detail={`${d.receivables.pendingBills} bills partly paid or unpaid`} value={<Money value={pendingOnBills} decimals={0} />} href="/bills" />
                  <Figure label="Advances we hold" detail="Customers who paid ahead" value={<Money value={rs(d.receivables.advances)} decimals={0} />} href="/customers" />
                </ul>
                {owed - rs(d.receivables.advances) - pendingOnBills > 0.5 && (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    The difference between what customers owe and what is pending on bills is mostly opening balances brought forward from the paper khata.
                  </p>
                )}
              </SectionCard>
            </div>

            <SectionCard title="Monthly billed and money received" description="Last 12 months. The current month runs to today." className="mt-4">
              <TrendChart data={monthly} xKey="month" highlightLast height={290} series={[{ key: "billed", label: "Billed" }, { key: "received", label: "Received", color: "var(--chart-3)", type: "line" }]} />
            </SectionCard>

            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
              <SectionCard title="Who owes us most" className="xl:col-span-3" action={<Button asChild variant="ghost" size="sm"><Link href="/customers/outstanding">All balances <ArrowRight className="rtl:rotate-180" /></Link></Button>} contentClassName="p-0">
                {d.topOwing.length === 0 ? (
                  <EmptyState icon={Users} title="No customer owes anything" className="py-8" />
                ) : (
                  <Table>
                    <TableBody>
                      {d.topOwing.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="max-w-[260px]">
                            <Link href={`/customers/${c.id}`} className="block truncate font-medium hover:text-primary hover:underline">{c.name}</Link>
                            <span className="num block text-xs text-muted-foreground">{c.code}</span>
                          </TableCell>
                          <TableCell className="text-end font-semibold text-destructive"><Money value={rs(c.balance)} decimals={0} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </SectionCard>
              <SectionCard title="Latest bills" className="xl:col-span-2" action={<Button asChild variant="ghost" size="sm"><Link href="/bills">All bills <ArrowRight className="rtl:rotate-180" /></Link></Button>} contentClassName="px-2 pt-0 pb-2">
                {d.latestBills.length === 0 ? (
                  <EmptyState icon={TrendingUp} title="No bills recorded yet" className="py-8" />
                ) : (
                  <ul className="space-y-0.5">
                    {d.latestBills.map((b) => (
                      <li key={b.id}>
                        <Link href={`/bills/${b.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-muted/70">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{b.customerName}</span>
                            <span className="block truncate text-xs text-muted-foreground"><span className="num">{b.number}</span> · {formatDate(b.date)}</span>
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
        <span className="block font-medium">{label}</span>
        <span className="block text-xs font-normal text-muted-foreground">{sub} · {f.billCount.toLocaleString("en-US")} bill{f.billCount === 1 ? "" : "s"}</span>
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
