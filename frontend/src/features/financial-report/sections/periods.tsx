"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Trophy, TrendingDown } from "lucide-react";
import { TrendChart, CHART_COLORS } from "@/components/charts/charts";
import { SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { InfoNote } from "@/components/shared/misc";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { rs } from "@/lib/api/money";
import { useApi } from "@/lib/api/use-api";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";
import { Loaded } from "@/features/record-book/common";
import { monthName, rangeQuery } from "../period";
import type { MonthRow, Monthly, Range, Revenue, Yearly } from "../types";
import { Change, StatementRow, pct } from "../ui";

/** The months to show: the selected period, or the 12 months up to its end when it is shorter than two months. */
export function monthlyRange(range: Range): Range {
  const [fy, fm] = range.from.split("-").map(Number) as [number, number];
  const [ty, tm] = range.to.split("-").map(Number) as [number, number];
  if (ty * 12 + tm - (fy * 12 + fm) >= 1) return range;
  const start = new Date(Date.UTC(ty, tm - 12, 1)).toISOString().slice(0, 10);
  return { from: start, to: range.to };
}

export function MonthlySection({ range }: { range: Range }) {
  const r = monthlyRange(range);
  const state = useApi<Monthly>(`/reports/financial/monthly?${rangeQuery(r)}`);
  const [open, setOpen] = useState<MonthRow | null>(null);
  return (
    <Loaded state={state} rows={8}>
      {(m) => {
        const chart = m.months.map((x) => ({ month: monthName(x.month), revenue: rs(x.revenue), expenses: rs(x.expenses), collected: rs(x.collected), surplus: rs(x.surplusBeforeCost) }));
        return (
          <div className="space-y-4">
            {r !== range && <InfoNote>{tr("The selected period is shorter than two months, so the twelve months up to its end are shown.")}</InfoNote>}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Highlight icon={Trophy} label="Best month (revenue)" month={m.best?.month} value={m.best?.revenue} note={`Ranked on ${m.rankedOn}`} />
              <Highlight icon={TrendingDown} label="Lowest month (revenue)" month={m.worst?.month} value={m.worst?.revenue} note={`Ranked on ${m.rankedOn}`} />
              <div className="rounded-2xl border border-border/80 bg-muted/70 p-1">
                <div className="rounded-xl border border-border/70 bg-card p-4">
                  <div className="label-mono">{tr("Across these months")}</div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">{tr("Revenue")}</dt>
                    <dd className="text-end font-semibold"><Money value={rs(m.totals.revenue)} decimals={0} /></dd>
                    <dt className="text-muted-foreground">{tr("Collected")}</dt>
                    <dd className="text-end font-semibold"><Money value={rs(m.totals.collected)} decimals={0} /></dd>
                    <dt className="text-muted-foreground">{tr("Expenses")}</dt>
                    <dd className="text-end font-semibold"><Money value={rs(m.totals.expenses)} decimals={0} /></dd>
                  </dl>
                </div>
              </div>
            </div>

            <SectionCard title={tr("Month by month")} description={tr("Bars: revenue, money collected and expenses. Line: revenue less expenses (before the cost of goods).")}>
              <TrendChart
                data={chart}
                xKey="month"
                height={300}
                series={[
                  { key: "revenue", label: "Revenue", color: "var(--chart-1)" },
                  { key: "collected", label: "Collected", color: "var(--chart-2)" },
                  { key: "expenses", label: "Expenses", color: "var(--chart-4)" },
                  { key: "surplus", label: "Surplus before cost of goods", color: "var(--chart-3)", type: "line" },
                ]}
              />
            </SectionCard>

            <SectionCard title={tr("Monthly figures")} description={tr("Select a month for its full breakdown")} contentClassName="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>{tr("Month")}</TableHead>
                      <TableHead className="text-end">{tr("Revenue")}</TableHead>
                      <TableHead className="text-end">{tr("Growth")}</TableHead>
                      <TableHead className="text-end">{tr("Expenses")}</TableHead>
                      <TableHead className="text-end">{tr("Surplus before cost")}</TableHead>
                      <TableHead className="text-end">{tr("Collected")}</TableHead>
                      <TableHead className="text-end">{tr("Owed at month end")}</TableHead>
                      <TableHead className="text-end">{tr("Bills")}</TableHead>
                      <TableHead className="w-8" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {m.months.map((x) => (
                      <TableRow key={x.month} className={cn("cursor-pointer", m.best?.month === x.month && "bg-success/[0.04]")} onClick={() => setOpen(x)}>
                        <TableCell className="font-medium">
                          {tr(monthName(x.month, true))}
                          {!x.complete && <span className="ms-1.5 text-xs font-normal text-muted-foreground">{tr("(part)")}</span>}
                        </TableCell>
                        <TableCell className="text-end"><Money value={rs(x.revenue)} decimals={0} /></TableCell>
                        <TableCell className="text-end"><Change value={x.revenueGrowth} /></TableCell>
                        <TableCell className="text-end"><Money value={rs(x.expenses)} decimals={0} /></TableCell>
                        <TableCell className="text-end"><Money value={rs(x.surplusBeforeCost)} decimals={0} colorize /></TableCell>
                        <TableCell className="text-end"><Money value={rs(x.collected)} decimals={0} /></TableCell>
                        <TableCell className="text-end"><Money value={rs(x.receivableAtEnd)} decimals={0} /></TableCell>
                        <TableCell className="num text-end">{x.billCount}</TableCell>
                        <TableCell><ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">{tr("Total")}</TableCell>
                      <TableCell className="text-end font-semibold"><Money value={rs(m.totals.revenue)} decimals={0} /></TableCell>
                      <TableCell />
                      <TableCell className="text-end font-semibold"><Money value={rs(m.totals.expenses)} decimals={0} /></TableCell>
                      <TableCell className="text-end font-semibold"><Money value={rs(m.totals.surplusBeforeCost)} decimals={0} colorize /></TableCell>
                      <TableCell className="text-end font-semibold"><Money value={rs(m.totals.collected)} decimals={0} /></TableCell>
                      <TableCell />
                      <TableCell className="num text-end font-semibold">{m.totals.billCount}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </SectionCard>
            <MonthSheet month={open} onClose={() => setOpen(null)} />
          </div>
        );
      }}
    </Loaded>
  );
}

function Highlight({ icon: Icon, label, month, value, note }: { icon: typeof Trophy; label: string; month?: string; value?: string; note: string }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-muted/70 p-1">
      <div className="rounded-xl border border-border/70 bg-card p-4">
        <div className="flex items-center justify-between">
          <span className="label-mono">{tr(label)}</span>
          <Icon className="size-4 text-muted-foreground" />
        </div>
        <div className="mt-2 text-lg font-semibold">{month ? tr(monthName(month, true)) : "—"}</div>
        <div className="text-sm text-muted-foreground">{value !== undefined ? <Money value={rs(value)} decimals={0} /> : tr("Not enough months")}</div>
      </div>
      <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">{tr(note)}</p>
    </div>
  );
}

/** One month in full: revenue, money, balances, expense heads, and who and what brought the revenue. */
function MonthSheet({ month, onClose }: { month: MonthRow | null; onClose: () => void }) {
  const revenue = useApi<Revenue>(month ? `/reports/financial/revenue?${rangeQuery({ from: month.from, to: month.to })}` : null);
  return (
    <Sheet open={!!month} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {month && (
          <>
            <SheetHeader>
              <SheetTitle>{tr(monthName(month.month, true))}</SheetTitle>
              <SheetDescription>{tr(month.complete ? "Whole month" : `Part month, ${month.from} to ${month.to}`)}</SheetDescription>
            </SheetHeader>
            <div className="space-y-5 px-4 pb-6">
              <div className="divide-y divide-border/70 rounded-xl border border-border/70 px-4">
                <StatementRow label="Items sold" value={rs(month.sales)} level={1} />
                <StatementRow label="Charges (delivery, cutting, loading)" value={rs(month.otherIncome)} level={1} />
                <StatementRow label="Discounts given" value={rs(month.discounts)} level={1} negative />
                <StatementRow label="Revenue" value={rs(month.revenue)} strong />
                <StatementRow label="Shop running costs" value={rs(month.operatingExpenses)} level={1} negative />
                <StatementRow label="Staff Eidi, bonuses & gifts" value={rs(month.staffBenefits)} level={1} negative />
                <StatementRow label="Surplus before cost of goods" value={rs(month.surplusBeforeCost)} strong note="The cost of the goods sold is not recorded, so this is not profit." />
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Figure label="Collected from customers" value={month.collected} />
                <Figure label="Bills" count={month.billCount} />
                <Figure label="Average bill" value={month.averageBill ?? "0"} />
                <Figure label="Collected vs billed" text={pct(month.collectionRate)} />
                <Figure label="Owed to us at month end" value={month.receivableAtEnd} />
                <Figure label="Cash in hand at month end" value={month.cashAtEnd} />
                <Figure label="Owner took" value={month.ownerDrawings} />
                <Figure label="Staff advances given" value={month.advancesGiven} />
              </div>
              <div>
                <h3 className="label-mono mb-2">{tr("Expenses by head")}</h3>
                {month.expensesByHead.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{tr("No expenses recorded this month.")}</p>
                ) : (
                  <ul className="divide-y divide-border/70 text-sm">
                    {month.expensesByHead.map((e) => (
                      <li key={e.code} className="flex justify-between py-1.5">
                        <span>{tr(e.name)}</span>
                        <Money value={rs(e.amount)} decimals={0} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Loaded state={revenue} rows={3}>
                {(rv) => (
                  <div className="space-y-4">
                    <div>
                      <h3 className="label-mono mb-2">{tr("Top customers")}</h3>
                      <ul className="divide-y divide-border/70 text-sm">
                        {rv.byCustomer.slice(0, 6).map((c) => (
                          <li key={c.id} className="flex justify-between gap-3 py-1.5">
                            {c.isWalkIn ? <span>{tr(c.name)}</span> : <Link href={`/customers/${c.id}`} className="truncate hover:underline">{tr(c.name)}</Link>}
                            <Money value={rs(c.billed)} decimals={0} />
                          </li>
                        ))}
                        {rv.byCustomer.length === 0 && <li className="py-1.5 text-muted-foreground">{tr("No bills this month.")}</li>}
                      </ul>
                    </div>
                    <div>
                      <h3 className="label-mono mb-2">{tr("Top items")}</h3>
                      <ul className="divide-y divide-border/70 text-sm">
                        {rv.byItem.slice(0, 6).map((i) => (
                          <li key={i.item} className="flex justify-between gap-3 py-1.5">
                            <span className="truncate">{tr(i.item)}</span>
                            <Money value={rs(i.amount)} decimals={0} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </Loaded>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Figure({ label, value, count, text }: { label: string; value?: string; count?: number; text?: string }) {
  return (
    <div className="rounded-lg border border-border/70 px-3 py-2">
      <div className="text-xs text-muted-foreground">{tr(label)}</div>
      <div className="mt-0.5 font-semibold">{text !== undefined ? <span className="num">{text}</span> : count !== undefined ? <span className="num">{count}</span> : <Money value={rs(value)} decimals={0} />}</div>
    </div>
  );
}

// ───────────────────────────── Yearly ─────────────────────────────

const YEAR_ROWS: Array<{ key: string; label: string; growthKey?: string; count?: boolean; goodWhenUp?: boolean | null }> = [
  { key: "revenue", label: "Revenue", growthKey: "revenueGrowth" },
  { key: "expenses", label: "Expenses", goodWhenUp: false },
  { key: "surplusBeforeCost", label: "Surplus before cost of goods", growthKey: "surplusGrowth" },
  { key: "collected", label: "Payments collected", growthKey: "collectedGrowth" },
  { key: "receivableAtEnd", label: "Owed to us at year end", goodWhenUp: false },
  { key: "billCount", label: "Bills (orders)", count: true },
  { key: "averageBill", label: "Average bill" },
  { key: "ownerDrawings", label: "Owner took", goodWhenUp: null },
];

export function YearlySection() {
  const state = useApi<Yearly>("/reports/financial/yearly");
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  return (
    <Loaded state={state} rows={6}>
      {(y) => <YearlyBody y={y} hidden={hidden} setHidden={setHidden} />}
    </Loaded>
  );
}

function YearlyBody({ y, hidden, setHidden }: { y: Yearly; hidden: Set<number>; setHidden: (s: Set<number>) => void }) {
  const years = y.years.filter((r) => !hidden.has(r.year));
  const chart = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const row: Record<string, string | number> = { month: monthName(`2000-${String(i + 1).padStart(2, "0")}`).slice(0, 3) };
        for (const yr of years) {
          const m = yr.months[i]!;
          if (!m.future) row[String(yr.year)] = rs(m.revenue);
        }
        return row;
      }),
    [years],
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">{tr("Years to compare:")}</span>
        {y.years.map((r) => (
          <Button
            key={r.year}
            size="sm"
            variant={hidden.has(r.year) ? "outline" : "secondary"}
            onClick={() => {
              const next = new Set(hidden);
              if (next.has(r.year)) next.delete(r.year);
              else if (y.years.length - next.size > 1) next.add(r.year);
              setHidden(next);
            }}
          >
            {r.year}
          </Button>
        ))}
      </div>
      <SectionCard title={tr("Revenue by month, year against year")}>
        <TrendChart data={chart} xKey="month" height={280} series={years.map((yr, i) => ({ key: String(yr.year), label: String(yr.year), color: CHART_COLORS[i % CHART_COLORS.length], type: "line" as const }))} />
      </SectionCard>
      <SectionCard title={tr("Years side by side")} description={tr("The current year runs to today; change is against the year before")} contentClassName="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>{tr("Figure")}</TableHead>
                {years.map((yr) => (
                  <TableHead key={yr.year} className="text-end">
                    {yr.year}
                    {yr.toDate && <span className="block text-[11px] font-normal text-muted-foreground">{tr("to date")}</span>}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {YEAR_ROWS.map((row) => (
                <TableRow key={row.key}>
                  <TableCell className="font-medium">{tr(row.label)}</TableCell>
                  {years.map((yr) => {
                    const v = (yr as unknown as Record<string, string | number | null>)[row.key];
                    const g = row.growthKey ? ((yr as unknown as Record<string, number | null>)[row.growthKey] ?? null) : null;
                    return (
                      <TableCell key={yr.year} className="text-end">
                        <div>{row.count ? <span className="num">{Number(v ?? 0).toLocaleString("en-US")}</span> : <Money value={rs(v as string)} decimals={0} colorize={row.key === "surplusBeforeCost"} />}</div>
                        {row.growthKey && g !== null && <div className="text-xs"><Change value={g} goodWhenUp={row.goodWhenUp ?? true} /></div>}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
              <TableRow>
                <TableCell className="font-medium">{tr("Best month")}</TableCell>
                {years.map((yr) => (
                  <TableCell key={yr.year} className="text-end text-sm">{yr.bestMonth ? <>{tr(monthName(yr.bestMonth.month))} · <Money value={rs(yr.bestMonth.revenue)} decimals={0} /></> : "—"}</TableCell>
                ))}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">{tr("Weakest month")}</TableCell>
                {years.map((yr) => (
                  <TableCell key={yr.year} className="text-end text-sm">{yr.worstMonth ? <>{tr(monthName(yr.worstMonth.month))} · <Money value={rs(yr.worstMonth.revenue)} decimals={0} /></> : "—"}</TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </SectionCard>
      {y.firstRecord && <InfoNote>{tr(`Records in the app start on ${y.firstRecord}. Years before that are in the paper registers, so a low first year reflects partial records, not low business.`)}</InfoNote>}
    </div>
  );
}
