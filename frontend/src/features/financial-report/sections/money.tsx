"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, CircleAlert } from "lucide-react";
import { DonutChart, TrendChart, CHART_COLORS } from "@/components/charts/charts";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { rs } from "@/lib/api/money";
import { useCan } from "@/lib/api/session";
import { useApi } from "@/lib/api/use-api";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";
import { Loaded } from "@/features/record-book/common";
import { bucketLabel, dayName, monthName, rangeLabel, rangeQuery } from "../period";
import type { CashFlow, Expenses, Range, Staff } from "../types";
import { Change, Definitions, ShareBar, StatementRow, pct } from "../ui";
import { daysBetween } from "./util";

type G = CashFlow["granularity"];

export function defaultGranularity(range: Range): G {
  const days = daysBetween(range.from, range.to);
  if (days <= 31) return "day";
  if (days <= 184) return "week";
  if (days <= 731) return "month";
  return "year";
}

export function CashFlowSection({ range }: { range: Range }) {
  const [g, setG] = useState<G | null>(null);
  const [scope, setScope] = useState<"all" | "cash">("all");
  const granularity = g ?? defaultGranularity(range);
  const state = useApi<CashFlow>(`/reports/financial/cashflow?${rangeQuery(range)}&granularity=${granularity}&scope=${scope}`);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={scope} onValueChange={(v) => setScope(v as "all" | "cash")}>
          <TabsList>
            <TabsTrigger value="all">{tr("All money (cash, bank, wallets)")}</TabsTrigger>
            <TabsTrigger value="cash">{tr("Cash in shop only")}</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={granularity} onValueChange={(v) => setG(v as G)}>
          <TabsList>
            <TabsTrigger value="day">{tr("Daily")}</TabsTrigger>
            <TabsTrigger value="week">{tr("Weekly")}</TabsTrigger>
            <TabsTrigger value="month">{tr("Monthly")}</TabsTrigger>
            <TabsTrigger value="year">{tr("Yearly")}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <Loaded state={state} rows={8}>
        {(c) => {
          const ins = c.categories.filter((x) => x.direction === "in" && rs(x.amount) !== 0);
          const outs = c.categories.filter((x) => x.direction === "out" && rs(x.amount) !== 0);
          const chart = c.series.map((s) => ({ label: c.granularity === "day" ? s.key.slice(5) : c.granularity === "week" ? s.key.slice(5) : bucketLabel(s.key, c.granularity), in: rs(s.inflow), out: rs(s.outflow), closing: rs(s.closing) }));
          return (
            <>
              {c.granularity !== granularity && <InfoNote>{tr(`The range is long, so the table is grouped ${c.granularity === "week" ? "by week" : "by month"} instead.`)}</InfoNote>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Box label="Opening balance" value={c.opening} note={`At the start of ${dayName(c.range.from)}`} />
                <Box label="Money in" value={c.inflow} tone="in" />
                <Box label="Money out" value={c.outflow} tone="out" />
                <Box label="Closing balance" value={c.closing} note={`At the end of ${dayName(c.range.to)}`} strong />
              </div>
              {rs(c.checkDifference) !== 0 && (
                <InfoNote tone="warning">{tr(`Opening + in − out differs from the ledger's closing balance by Rs ${c.checkDifference}. Please report this.`)}</InfoNote>
              )}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
                <SectionCard title={tr("Where the money came from and went")} className="xl:col-span-2">
                  <div className="divide-y divide-border/60">
                    <StatementRow label="Opening balance" value={rs(c.opening)} strong className="border-t-0" />
                    {ins.map((x) => (
                      <StatementRow key={x.id} label={x.label} value={rs(x.amount)} level={1} />
                    ))}
                    {outs.map((x) => (
                      <StatementRow key={x.id} label={x.label} value={rs(x.amount)} level={1} negative />
                    ))}
                    {ins.length + outs.length === 0 && <p className="py-3 text-sm text-muted-foreground">{tr("No money moved in this period.")}</p>}
                    <StatementRow label="Closing balance" value={rs(c.closing)} strong />
                  </div>
                  {rs(c.movedBetweenOwnAccounts) !== 0 && (
                    <p className="mt-3 text-xs text-muted-foreground">
                      {tr(`Rs ${Math.round(rs(c.movedBetweenOwnAccounts)).toLocaleString("en-US")} was moved between the shop's own accounts. That is neither money in nor out of the business, so it is left out above.`)}
                    </p>
                  )}
                </SectionCard>
                <SectionCard title={tr("Money in and out over time")} description={tr("Bars: in and out. Line: balance at the end of each step.")} className="xl:col-span-3">
                  <TrendChart
                    data={chart}
                    xKey="label"
                    height={300}
                    series={[
                      { key: "in", label: "Money in", color: "var(--chart-2)" },
                      { key: "out", label: "Money out", color: "var(--chart-4)" },
                      { key: "closing", label: "Closing balance", color: "var(--chart-1)", type: "line" },
                    ]}
                  />
                </SectionCard>
              </div>

              <SectionCard title={tr("Cash flow is not profit")} description={tr("The same period, two different questions")}>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className="divide-y divide-border/60">
                    <div className="label-mono pb-2">{tr("Accounting (when bills and costs happen)")}</div>
                    <StatementRow label="Revenue" value={rs(c.versusProfit.revenue)} level={1} />
                    <StatementRow label="Expenses" value={rs(c.versusProfit.expenses)} level={1} negative />
                    <StatementRow label="Surplus before cost of goods" value={rs(c.versusProfit.surplusBeforeCost)} strong />
                  </div>
                  <div className="divide-y divide-border/60">
                    <div className="label-mono pb-2">{tr("Cash (when money actually moves)")}</div>
                    <StatementRow label="Net money in − out" value={rs(c.versusProfit.netCashMovement)} strong />
                    <StatementRow label="Billed but not yet collected" value={rs(c.versusProfit.receivableChange)} level={1} note="Billed minus collected in the period: positive means customers' balances grew" />
                  </div>
                </div>
              </SectionCard>

              <SectionCard title={tr(`Cash flow · ${c.granularity === "day" ? "daily" : c.granularity === "week" ? "weekly" : c.granularity === "month" ? "monthly" : "yearly"}`)} contentClassName="p-0">
                <div className="max-h-[520px] overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>{tr("Period")}</TableHead>
                        <TableHead className="text-end">{tr("Opening")}</TableHead>
                        <TableHead className="text-end">{tr("In")}</TableHead>
                        <TableHead className="text-end">{tr("Out")}</TableHead>
                        <TableHead className="text-end">{tr("Net")}</TableHead>
                        <TableHead className="text-end">{tr("Closing")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {c.series.map((s) => {
                        const quiet = rs(s.inflow) === 0 && rs(s.outflow) === 0;
                        return (
                          <TableRow key={s.key} className={cn(quiet && "text-muted-foreground")}>
                            <TableCell className="num whitespace-nowrap">
                              {tr(bucketLabel(s.key, c.granularity))}
                            </TableCell>
                            <TableCell className="text-end"><Money value={rs(s.opening)} decimals={0} /></TableCell>
                            <TableCell className="text-end"><Money value={rs(s.inflow)} decimals={0} hideZero /></TableCell>
                            <TableCell className="text-end"><Money value={rs(s.outflow)} decimals={0} hideZero /></TableCell>
                            <TableCell className="text-end"><Money value={rs(s.net)} decimals={0} colorize hideZero /></TableCell>
                            <TableCell className="text-end font-medium"><Money value={rs(s.closing)} decimals={0} colorize /></TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </SectionCard>
              <InfoNote>{tr("Opening cash and bank balances from before the app was used are not recorded, so balances count from zero on the first day of records.")}</InfoNote>
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

function Box({ label, value, note, tone, strong }: { label: string; value: string; note?: string; tone?: "in" | "out"; strong?: boolean }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-muted/70 p-1">
      <div className={cn("rounded-xl border border-border/70 bg-card p-4", strong && "border-foreground/15")}>
        <div className="flex items-center justify-between">
          <span className="label-mono">{tr(label)}</span>
          {tone === "in" && <ArrowDownLeft className="size-4 text-[oklch(0.5_0.13_154)]" />}
          {tone === "out" && <ArrowUpRight className="size-4 text-destructive" />}
        </div>
        <div className="mt-1.5 text-xl font-semibold"><Money value={rs(value)} decimals={0} colorize /></div>
      </div>
      {note && <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">{tr(note)}</p>}
    </div>
  );
}

// ───────────────────────────── Expenses ─────────────────────────────

export function ExpensesSection({ range }: { range: Range }) {
  const state = useApi<Expenses>(`/reports/financial/expenses?${rangeQuery(range)}`);
  return (
    <Loaded state={state} rows={8}>
      {(e) => {
        const spent = e.heads.filter((h) => rs(h.amount) !== 0);
        const codes = Object.keys(e.headNames).filter((code) => e.trend.some((t) => rs(t[code]) !== 0));
        const chart = e.trend.map((t) => {
          const row: Record<string, string | number> = { month: monthName(t.month!) };
          for (const code of codes) row[code] = rs(t[code]);
          return row;
        });
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Box label="Total expenses" value={e.totals.expenses} note={e.totals.change === null ? "No earlier figure" : `${e.totals.change >= 0 ? "Up" : "Down"} ${pct(Math.abs(e.totals.change))} on ${rangeLabel(e.previous)}`} strong />
              <Box label="Shop running costs" value={e.totals.operating} />
              <Box label="Staff Eidi, bonuses & gifts" value={e.totals.staffBenefits} />
              <div className="rounded-2xl border border-border/80 bg-muted/70 p-1">
                <div className="rounded-xl border border-border/70 bg-card p-4">
                  <span className="label-mono">{tr("Expenses as share of revenue")}</span>
                  <div className="num mt-1.5 text-xl font-semibold">{pct(e.totals.expenseToRevenue)}</div>
                </div>
                <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">{tr(e.totals.expenseToRevenue === null ? "No revenue in the period" : `Of Rs ${Math.round(rs(e.totals.revenue)).toLocaleString("en-US")} revenue`)}</p>
              </div>
            </div>

            {e.unusual.length > 0 && (
              <SectionCard title={tr("Unusual increases")}>
                <ul className="space-y-2">
                  {e.unusual.map((u, i) => (
                    <li key={`${u.code}-${i}`} className="flex gap-3 rounded-xl border border-warning/35 bg-warning/[0.08] px-3.5 py-2.5 text-sm">
                      <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{tr(u.name)}</div>
                        <div className="text-xs text-muted-foreground">{tr(u.reason)}</div>
                      </div>
                      <div className="text-end text-xs">
                        <Money value={rs(u.amount)} decimals={0} className="block text-sm font-semibold" />
                        <span className="text-muted-foreground">{tr("against")} <Money value={rs(u.compareWith)} decimals={0} /></span>
                      </div>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            )}

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              <SectionCard title={tr("By expense head")} description={tr(`Against ${rangeLabel(e.previous)}`)} className="xl:col-span-3" contentClassName="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>{tr("Head")}</TableHead>
                      <TableHead className="text-end">{tr("This period")}</TableHead>
                      <TableHead className="text-end">{tr("Previous")}</TableHead>
                      <TableHead className="text-end">{tr("Change")}</TableHead>
                      <TableHead className="text-end">{tr("Share")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {e.heads.map((h) => (
                      <TableRow key={h.code} className={rs(h.amount) === 0 && rs(h.previous) === 0 ? "text-muted-foreground" : undefined}>
                        <TableCell>
                          <span className="font-medium">{tr(h.name)}</span>
                          <span className="block text-xs text-muted-foreground">{tr(h.group)}</span>
                        </TableCell>
                        <TableCell className="text-end"><Money value={rs(h.amount)} decimals={0} hideZero /></TableCell>
                        <TableCell className="text-end text-muted-foreground"><Money value={rs(h.previous)} decimals={0} hideZero /></TableCell>
                        <TableCell className="text-end"><Change value={h.change} goodWhenUp={false} /></TableCell>
                        <TableCell className="text-end"><ShareBar value={h.share} className="justify-end" /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </SectionCard>
              <SectionCard title={tr("Where the money went")} className="xl:col-span-2">
                {spent.length ? <DonutChart data={spent.map((h) => ({ name: h.name, value: rs(h.amount) }))} height={260} /> : <p className="text-sm text-muted-foreground">{tr("No expenses recorded in this period. Record them in the Daily Cash Book.")}</p>}
              </SectionCard>
            </div>

            <SectionCard title={tr("Monthly expenses by head")} description={tr("Stacked by head")}>
              {codes.length ? (
                <TrendChart data={chart} xKey="month" height={280} stacked series={codes.map((code, i) => ({ key: code, label: e.headNames[code]!, color: CHART_COLORS[i % CHART_COLORS.length] }))} />
              ) : (
                <p className="text-sm text-muted-foreground">{tr("No expenses recorded in these months.")}</p>
              )}
            </SectionCard>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <SectionCard title={tr("Money out that is not an expense")}>
                <div className="divide-y divide-border/60">
                  <StatementRow label="Owner took (drawings)" value={rs(e.notExpenses.ownerDrawings)} note="The owner's own use. Reduces the business's money but is not a cost of running it." />
                  <StatementRow label="Staff advances given" value={rs(e.notExpenses.employeeAdvancesGiven)} note="Recoverable: staff pay it back. Tracked under Staff." />
                  <StatementRow label="Staff advances repaid" value={rs(e.notExpenses.employeeAdvancesRepaid)} />
                </div>
              </SectionCard>
              <SectionCard title={tr("Not tracked yet")}>
                <ul className="space-y-3 text-sm">
                  {e.notTracked.map((n) => (
                    <li key={n.name}>
                      <div className="font-medium">{tr(n.name)}</div>
                      <div className="text-xs leading-relaxed text-muted-foreground">{tr(n.detail)}</div>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            </div>
          </div>
        );
      }}
    </Loaded>
  );
}

// ───────────────────────────── Staff ─────────────────────────────

type StaffRow = Staff["employees"][number];
type HistoryRow = Staff["history"][number];

export function StaffSection({ range }: { range: Range }) {
  const canSee = useCan("employees.view");
  const state = useApi<Staff>(canSee ? `/reports/financial/employees?${rangeQuery(range)}` : null);
  if (!canSee) return <InfoNote>{tr("Staff figures need access to the staff register. Ask the owner if you need it.")}</InfoNote>;
  const staffCols: Column<StaffRow>[] = [
    { id: "name", header: "Employee", cell: (r) => <Link href={`/staff/${r.id}`} className="font-medium hover:underline">{tr(r.name)}</Link>, sortValue: (r) => r.name },
    { id: "given", header: "Advances given", align: "right", cell: (r) => <Money value={rs(r.advancesGiven)} decimals={0} hideZero />, sortValue: (r) => rs(r.advancesGiven) },
    { id: "repaid", header: "Repaid", align: "right", cell: (r) => <Money value={rs(r.repaid)} decimals={0} hideZero />, sortValue: (r) => rs(r.repaid) },
    { id: "eidi", header: "Eidi", align: "right", cell: (r) => <Money value={rs(r.eidi)} decimals={0} hideZero />, sortValue: (r) => rs(r.eidi) },
    { id: "other", header: "Bonus & gifts", align: "right", cell: (r) => <Money value={rs(r.otherBenefits)} decimals={0} hideZero />, sortValue: (r) => rs(r.otherBenefits), hideBelow: "md" },
    { id: "owes", header: "Owes the shop", align: "right", cell: (r) => <Money value={rs(r.outstanding)} decimals={0} hideZero className="font-semibold" />, sortValue: (r) => rs(r.outstanding) },
    { id: "last", header: "Last repayment", cell: (r) => <span className="num text-muted-foreground">{r.lastRepayment ? dayName(r.lastRepayment) : "—"}</span>, sortValue: (r) => r.lastRepayment ?? "", hideBelow: "lg" },
  ];
  const historyCols: Column<HistoryRow>[] = [
    { id: "date", header: "Date", cell: (r) => <span className="num">{dayName(r.date)}</span>, sortValue: (r) => r.date },
    { id: "number", header: "No.", cell: (r) => <Link href={`/staff/transactions/${r.id}`} className="num hover:underline">{r.number}</Link>, hideBelow: "md" },
    { id: "employee", header: "Employee", cell: (r) => tr(r.employee), sortValue: (r) => r.employee },
    { id: "type", header: "Type", cell: (r) => tr(r.label), sortValue: (r) => r.label },
    { id: "amount", header: "Amount", align: "right", cell: (r) => <Money value={rs(r.amount)} decimals={0} />, sortValue: (r) => rs(r.amount) },
  ];
  return (
    <Loaded state={state} rows={6}>
      {(s) => (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Box label="Advances given" value={s.totals.advancesGiven} tone="out" />
            <Box label="Advances repaid" value={s.totals.advancesRepaid} tone="in" />
            <Box label="Eidi, bonuses & gifts" value={s.totals.benefits} note="Expenses, never owed back" />
            <Box label="Staff owe the shop" value={s.totals.outstandingEnd} note={`Was Rs ${Math.round(rs(s.totals.outstandingStart)).toLocaleString("en-US")} at the start`} strong />
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            <SectionCard title={tr("Each employee")} className="xl:col-span-3" contentClassName="p-0">
              <DataTable data={s.employees} columns={staffCols} getRowId={(r) => r.id} searchText={(r) => r.name} searchPlaceholder={tr("Search staff…")} defaultSort={{ id: "owes", desc: true }} pageSize={10} dense emptyTitle={tr("No staff recorded")} />
            </SectionCard>
            <SectionCard title={tr("By type")} className="xl:col-span-2">
              {s.byType.length ? <DonutChart data={s.byType.map((t) => ({ name: t.label, value: rs(t.amount) }))} height={240} /> : <p className="text-sm text-muted-foreground">{tr("No staff money in this period.")}</p>}
              <p className="mt-3 text-xs text-muted-foreground">{tr("Salaries are not recorded in the app, so they don't appear here.")}</p>
            </SectionCard>
          </div>
          <SectionCard title={tr("Advances, repayments and Eidi in the period")} contentClassName="p-0">
            <DataTable data={s.history} columns={historyCols} getRowId={(r) => r.id} searchText={(r) => `${r.employee} ${r.label} ${r.number}`} defaultSort={{ id: "date", desc: true }} pageSize={10} dense emptyTitle={tr("Nothing recorded in this period")} />
          </SectionCard>
          <Definitions
            items={[
              ["Advances", "Salary advances, emergency loans and other advances: owed back to the shop. Not an expense."],
              ["Eidi, bonuses & gifts", "Given, not lent: counted as expenses."],
              ["Owes the shop", "Advances minus repayments, up to the end of the period."],
            ]}
          />
        </div>
      )}
    </Loaded>
  );
}

