"use client";

import { Banknote, BookUser, FileText, HandCoins, Landmark, Receipt, ReceiptText, Scale, UserMinus, Wallet } from "lucide-react";
import { TrendChart } from "@/components/charts/charts";
import { SectionCard } from "@/components/shared/misc";
import { StatGroupLabel } from "@/components/shared/stat-card";
import { rs } from "@/lib/api/money";
import { useApi } from "@/lib/api/use-api";
import { tr } from "@/lib/i18n";
import { Loaded } from "@/features/record-book/common";
import { monthName, rangeLabel, rangeQuery } from "../period";
import type { Overview, Range } from "../types";
import { DataGapList, Definitions, InsightList, KpiCard, UnavailableCard, pct } from "../ui";

const fmt = (v: number) => `Rs ${Math.round(v).toLocaleString("en-US")}`;

/** The owner's questions, answered in plain sentences from the figures. */
function summary(o: Overview): Array<[string, string]> {
  const c = o.current;
  const k = o.kpis;
  const rev = rs(c.revenue);
  const growth = k.revenue.change;
  const surplus = rs(c.surplusBeforeCost);
  return [
    ["How much did the business generate?", `${fmt(rev)} of revenue from ${c.billCount.toLocaleString("en-US")} bills${c.averageBill ? ` (average bill ${fmt(rs(c.averageBill))})` : ""}.`],
    ["How much was actually collected?", `${fmt(rs(c.collected))} came in from customers${c.collectionRate !== null ? ` — ${pct(c.collectionRate)} of what was billed in the period` : ""}.`],
    ["How much was spent?", `${fmt(rs(c.expenses))} of recorded expenses. Separately, the owner took ${fmt(rs(c.ownerDrawings))} and staff were advanced ${fmt(rs(c.advancesGiven))} (to be paid back).`],
    ["How much profit was made?", `Not known: the cost of the goods sold isn't recorded. Revenue less recorded expenses is ${fmt(surplus)}, but the cost of the iron and hardware sold still has to come out of that.`],
    ["How much is still owed to us?", `${fmt(rs(o.end.receivable))} by ${o.end.owingCustomers} customers at ${rangeLabel({ from: o.end.asOf, to: o.end.asOf })} (it was ${fmt(rs(o.start.receivable))} at the start of the period).`],
    ["Is the business growing?", growth === null ? "There is no revenue in the previous period to compare with." : `Revenue is ${growth >= 0 ? "up" : "down"} ${pct(Math.abs(growth))} on the previous period (${rangeLabel(o.previous)}).`],
  ];
}

export function OverviewSection({ range }: { range: Range }) {
  const state = useApi<Overview>(`/reports/financial/overview?${rangeQuery(range)}`);
  return (
    <Loaded state={state} rows={8}>
      {(o) => {
        const k = o.kpis;
        const trend = o.trend.map((t) => ({ month: monthName(t.month), revenue: rs(t.revenue), collected: rs(t.collected), expenses: rs(t.expenses), surplus: rs(t.surplusBeforeCost) }));
        return (
          <div className="space-y-6">
            <p className="text-xs text-muted-foreground">
              {tr(`Compared with ${rangeLabel(o.previous)}. Balances (money owed, cash, advances) are at the end of each period.`)}
              {o.firstRecord && <> {tr(`Records in the app start on ${rangeLabel({ from: o.firstRecord, to: o.firstRecord })}.`)}</>}
            </p>

            <section>
              <StatGroupLabel>{tr("Sales and profit")}</StatGroupLabel>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard featured label="Revenue generated" icon={FileText} kpi={k.revenue} hint={tr("Bills recorded: items + charges − discounts")} />
                <KpiCard label="Surplus before cost of goods" icon={Scale} kpi={k.surplusBeforeCost} hint={tr("Revenue − recorded expenses. Not profit.")} />
                <UnavailableCard label="Gross profit" reason={o.unavailable.grossProfit} />
                <UnavailableCard label="Net profit" reason={o.unavailable.netProfit} />
              </div>
            </section>

            <section>
              <StatGroupLabel>{tr("Money in and out")}</StatGroupLabel>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard featured label="Cash collected" icon={HandCoins} kpi={k.collected} hint={tr("Payments received from customers")} tone="success" />
                <KpiCard label="Business expenses" icon={Receipt} kpi={k.expenses} goodWhenUp={false} hint={tr("Shop costs + staff Eidi, bonuses, gifts")} />
                <KpiCard label="Cash in hand" icon={Banknote} kpi={k.cashInHand} hint={tr("Cash in Shop at the period end")} />
                <KpiCard label="Cash, bank and wallets" icon={Landmark} kpi={k.moneyTotal} hint={tr("All the shop's money at the period end")} />
              </div>
            </section>

            <section>
              <StatGroupLabel>{tr("Customers, orders and staff")}</StatGroupLabel>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard featured label="Customers owe us" icon={BookUser} kpi={k.receivable} goodWhenUp={false} tone="danger" hint={tr(`${o.end.owingCustomers} customers, at the period end`)} />
                <KpiCard label="Customer credit (advances held)" icon={Wallet} kpi={k.customerAdvances} goodWhenUp={null} hint={tr("Customers who paid ahead of billing")} />
                <KpiCard label="Staff advances outstanding" icon={UserMinus} kpi={k.employeeAdvances} goodWhenUp={false} hint={tr("Owed back to the shop by staff")} />
                <KpiCard label="Bills (orders)" icon={ReceiptText} kpi={k.billCount} count hint={tr(o.current.averageBill ? `Average bill Rs ${Math.round(rs(o.current.averageBill)).toLocaleString("en-US")}` : "No bills")} />
              </div>
            </section>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              <SectionCard title={tr("Last 12 months")} description={tr("Revenue, money collected and expenses each month; the line is revenue less expenses")} className="xl:col-span-3">
                <TrendChart
                  data={trend}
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
              <SectionCard title={tr("What needs attention")} description={tr("Found automatically from the records")} className="xl:col-span-2">
                <InsightList insights={o.insights} />
              </SectionCard>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              <SectionCard title={tr("The period in plain words")} className="xl:col-span-3">
                <dl className="space-y-3">
                  {summary(o).map(([q, a]) => (
                    <div key={q}>
                      <dt className="text-sm font-medium">{tr(q)}</dt>
                      <dd className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{tr(a)}</dd>
                    </div>
                  ))}
                </dl>
              </SectionCard>
              <SectionCard title={tr("Missing information")} description={tr("What the records can't tell you yet, and why")} className="xl:col-span-2">
                <DataGapList gaps={o.dataGaps} />
              </SectionCard>
            </div>

            <SectionCard title={tr("What each figure means")}>
              <Definitions
                items={[
                  ["Revenue generated", "Sales recorded on bills by bill date: items plus charges, minus discounts. Cancelled bills are left out; edited bills count at their corrected amount."],
                  ["Cash collected", "Money that actually came in from customers, by payment date, whatever bill it paid. Reversed payments are left out."],
                  ["Customers owe us", "The total of customer khata balances that are above zero at the end of the period, including opening balances from the paper khata."],
                  ["Business expenses", "Expense heads in the Daily Cash Book plus staff Eidi, bonuses and gifts. Owner drawings, staff advances and moving money between the shop's accounts are not expenses."],
                  ["Surplus before cost of goods", "Revenue minus recorded expenses. It is not profit, because what the shop paid for the goods it sold is not recorded."],
                  ["Staff advances", "Money given to staff that they are to pay back. It is a balance owed to the shop, not an expense."],
                ]}
              />
            </SectionCard>
          </div>
        );
      }}
    </Loaded>
  );
}

