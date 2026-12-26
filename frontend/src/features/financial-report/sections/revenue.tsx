"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { DonutChart, RankingChart, TrendChart } from "@/components/charts/charts";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { rs } from "@/lib/api/money";
import { useApi } from "@/lib/api/use-api";
import { tr } from "@/lib/i18n";
import { BillStateBadge, Loaded } from "@/features/record-book/common";
import type { PaymentState } from "@/lib/api/types";
import { dayName, monthName, rangeLabel, rangeQuery } from "../period";
import type { Monthly, Overview, Range, Revenue } from "../types";
import { Change, ShareBar, StatementRow, UnavailableCard, pct } from "../ui";
import { monthlyRange } from "./periods";

export function RevenueSection({ range }: { range: Range }) {
  const state = useApi<Revenue>(`/reports/financial/revenue?${rangeQuery(range)}`);
  const [openItem, setOpenItem] = useState<string | null>(null);
  return (
    <Loaded state={state} rows={8}>
      {(r) => (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Revenue" value={r.composition.revenue} extra={<Change value={r.composition.change} />} />
            <Tile label="Items sold" value={r.composition.sales} />
            <Tile label="Charges (delivery, cutting, loading)" value={r.composition.otherIncome} />
            <Tile label="Discounts given" value={r.composition.discounts} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            <SectionCard title={tr("By customer type")} description={tr(`Against ${rangeLabel(r.previous)}`)} className="xl:col-span-2">
              {r.byCustomerType.length === 0 ? (
                <p className="text-sm text-muted-foreground">{tr("No bills in this period.")}</p>
              ) : (
                <>
                  <DonutChart data={r.byCustomerType.map((t) => ({ name: t.label, value: rs(t.amount) }))} height={220} />
                  <ul className="mt-3 divide-y divide-border/70 text-sm">
                    {r.byCustomerType.map((t) => (
                      <li key={t.type} className="flex items-center gap-3 py-2">
                        <span className="min-w-0 flex-1 truncate">{tr(t.label)}</span>
                        <ShareBar value={t.share} />
                        <Money value={rs(t.amount)} decimals={0} className="w-24 text-end" />
                        <span className="w-16 text-end text-xs"><Change value={t.change} /></span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </SectionCard>
            <SectionCard title={tr("Top customers by revenue")} className="xl:col-span-3" contentClassName="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>{tr("Customer")}</TableHead>
                    <TableHead className="text-end">{tr("Bills")}</TableHead>
                    <TableHead className="text-end">{tr("Billed")}</TableHead>
                    <TableHead className="text-end">{tr("Share")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.byCustomer.slice(0, 12).map((c, i) => (
                    <TableRow key={c.id}>
                      <TableCell className="num text-muted-foreground">{i + 1}</TableCell>
                      <TableCell className="max-w-[240px] truncate font-medium">{c.isWalkIn ? tr(c.name) : <Link href={`/customers/${c.id}`} className="hover:underline">{tr(c.name)}</Link>}</TableCell>
                      <TableCell className="num text-end">{c.bills}</TableCell>
                      <TableCell className="text-end"><Money value={rs(c.billed)} decimals={0} /></TableCell>
                      <TableCell className="text-end"><ShareBar value={c.share} className="justify-end" /></TableCell>
                    </TableRow>
                  ))}
                  {r.byCustomer.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">{tr("No bills in this period.")}</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </SectionCard>
          </div>

          <SectionCard title={tr("By item")} description={tr("Line amounts on bills, before bill discounts and charges. Select an item to see its sizes.")} contentClassName="p-0">
            {r.byItem.length > 0 && (
              <div className="border-b border-border/70 p-5">
                <RankingChart data={r.byItem.slice(0, 10).map((i) => ({ name: i.item, value: rs(i.amount) }))} height={Math.max(160, Math.min(10, r.byItem.length) * 30)} />
              </div>
            )}
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{tr("Item")}</TableHead>
                    <TableHead className="text-end">{tr("Bills")}</TableHead>
                    <TableHead className="text-end">{tr("Amount")}</TableHead>
                    <TableHead className="text-end">{tr("Share")}</TableHead>
                    <TableHead className="text-end">{tr("vs previous")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.byItem.map((i) => (
                    <Fragment key={i.item}>
                      <TableRow className="cursor-pointer" onClick={() => setOpenItem(openItem === i.item ? null : i.item)}>
                        <TableCell className="font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            {openItem === i.item ? <ChevronDown className="size-4 text-muted-foreground" /> : <ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" />}
                            {tr(i.item)}
                          </span>
                        </TableCell>
                        <TableCell className="num text-end">{i.bills}</TableCell>
                        <TableCell className="text-end"><Money value={rs(i.amount)} decimals={0} /></TableCell>
                        <TableCell className="text-end"><ShareBar value={i.share} className="justify-end" /></TableCell>
                        <TableCell className="text-end"><Change value={i.change} /></TableCell>
                      </TableRow>
                      {openItem === i.item &&
                        (i.listed
                          ? i.sizes.map((s) => (
                              <TableRow key={`${i.item}-${s.size}`} className="bg-muted/30 hover:bg-muted/30">
                                <TableCell className="ps-12 text-sm text-muted-foreground">{tr(s.size ?? "No size")}</TableCell>
                                <TableCell className="num text-end text-sm text-muted-foreground">{s.qty ? `${Number(s.qty).toLocaleString("en-US")} ${s.unit ?? ""}` : ""}</TableCell>
                                <TableCell className="text-end text-sm"><Money value={rs(s.amount)} decimals={0} /></TableCell>
                                <TableCell colSpan={2} />
                              </TableRow>
                            ))
                          : r.topTyped.map((t) => (
                              <TableRow key={t.description} className="bg-muted/30 hover:bg-muted/30">
                                <TableCell className="ps-12 text-sm text-muted-foreground">{t.description}</TableCell>
                                <TableCell className="num text-end text-sm text-muted-foreground">{t.lines} {tr("lines")}</TableCell>
                                <TableCell className="text-end text-sm"><Money value={rs(t.amount)} decimals={0} /></TableCell>
                                <TableCell colSpan={2} />
                              </TableRow>
                            )))}
                    </Fragment>
                  ))}
                  {r.byItem.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">{tr("No bills in this period.")}</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <div className="space-y-2 border-t border-border/70 p-4">
              {r.typedShare !== null && r.typedShare > 0 && (
                <InfoNote tone={r.typedShare > 30 ? "warning" : "info"}>
                  {tr(`${pct(r.typedShare)} of item sales were typed on the bill instead of picked from the item list, so they can't be grouped by item. Picking items from the list makes this breakdown more complete.`)}
                </InfoNote>
              )}
              {rs(r.reconciliation.difference) !== 0 && (
                <InfoNote tone="warning">{tr(`Item lines add up to Rs ${r.reconciliation.itemLines}, the Sales account shows Rs ${r.reconciliation.salesAccount}. They should always agree, so the difference (Rs ${r.reconciliation.difference}) points to a bill whose lines and ledger entry disagree. Please report it.`)}</InfoNote>
              )}
              <InfoNote>{tr("CNC laser cutting, trailer body parts and iron sheets are not recorded as categories on bills, so they can't be separated reliably. Use “By customer type” (e.g. trailer body makers) and “By item” instead, or add categories to the item list.")}</InfoNote>
            </div>
          </SectionCard>

          <SectionCard title={tr("Large orders")} description={tr(`${r.largeBills.rule}: ${r.largeBills.count} of ${r.largeBills.billCount} bills brought ${pct(r.largeBills.share)} of the value billed`)} contentClassName="p-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>{tr("Bill")}</TableHead>
                  <TableHead>{tr("Date")}</TableHead>
                  <TableHead>{tr("Customer")}</TableHead>
                  <TableHead className="text-end">{tr("Total")}</TableHead>
                  <TableHead className="text-end">{tr("Still pending")}</TableHead>
                  <TableHead>{tr("Status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.largeBills.bills.map((b, i) => (
                  <TableRow key={b.id} className={i < r.largeBills.count ? "bg-muted/30" : undefined}>
                    <TableCell><Link href={`/bills/${b.id}`} className="num font-medium hover:underline">{b.number}</Link></TableCell>
                    <TableCell className="num text-muted-foreground">{dayName(b.date)}</TableCell>
                    <TableCell className="max-w-[220px] truncate">{tr(b.customer)}</TableCell>
                    <TableCell className="text-end font-medium"><Money value={rs(b.total)} decimals={0} /></TableCell>
                    <TableCell className="text-end"><Money value={rs(b.outstanding)} decimals={0} hideZero /></TableCell>
                    <TableCell><BillStateBadge state={b.state as PaymentState} /></TableCell>
                  </TableRow>
                ))}
                {r.largeBills.bills.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">{tr("No bills in this period.")}</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </SectionCard>
        </div>
      )}
    </Loaded>
  );
}

function Tile({ label, value, extra }: { label: string; value: string; extra?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-muted/70 p-1">
      <div className="rounded-xl border border-border/70 bg-card p-4">
        <div className="label-mono">{tr(label)}</div>
        <div className="mt-1.5 flex items-baseline justify-between gap-2 text-xl font-semibold">
          <Money value={rs(value)} decimals={0} />
          {extra && <span className="text-xs">{extra}</span>}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── Profitability ─────────────────────────────

export function ProfitSection({ range }: { range: Range }) {
  const overview = useApi<Overview>(`/reports/financial/overview?${rangeQuery(range)}`);
  const monthly = useApi<Monthly>(`/reports/financial/monthly?${rangeQuery(monthlyRange(range))}`);
  return (
    <Loaded state={overview} rows={8}>
      {(o) => {
        const c = o.current;
        return (
          <div className="space-y-4">
            <InfoNote tone="warning">
              {tr("Profit can't be calculated yet: what the shop paid for the iron and hardware it sold is not recorded. The statement below shows everything that is recorded and marks what is missing, instead of guessing. It is not built from cash: bills count when they are made, payments only reduce what customers owe.")}
            </InfoNote>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              <SectionCard title={tr(`Profit and loss · ${rangeLabel(range)}`)} className="xl:col-span-3">
                <div className="divide-y divide-border/60">
                  <StatementRow label="Items sold" value={rs(c.sales)} level={1} />
                  <StatementRow label="Charges (delivery, cutting, loading)" value={rs(c.otherIncome)} level={1} />
                  <StatementRow label="Discounts given" value={rs(c.discounts)} level={1} negative />
                  <StatementRow label="Total revenue" value={rs(c.revenue)} strong />
                  <StatementRow label="Direct costs (cost of goods sold)" unavailable={o.unavailable.directCosts} note="Purchases of iron, sheets and hardware; materials used in CNC work" />
                  <StatementRow label="Gross profit" unavailable={o.unavailable.grossProfit} strong />
                  <StatementRow label="Shop running costs" value={rs(c.operatingExpenses)} level={1} negative note="Rent, electricity, phone, tea, transport, repairs, other" />
                  <StatementRow label="Staff Eidi, bonuses & gifts" value={rs(c.staffBenefits)} level={1} negative />
                  <StatementRow label="Staff salaries" unavailable="Salaries are not recorded in the app." />
                  <StatementRow label="Surplus before cost of goods" value={rs(c.surplusBeforeCost)} strong note={`Revenue less recorded expenses${c.surplusMargin !== null ? ` · ${pct(c.surplusMargin)} of revenue` : ""}`} />
                  <StatementRow label="Net profit" unavailable={o.unavailable.netProfit} strong />
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                  {tr("Not in this statement on purpose: the owner's drawings (money taken out of the business, not a cost), staff advances (owed back to the shop) and money moved between the shop's own accounts.")}
                </p>
              </SectionCard>
              <div className="space-y-4 xl:col-span-2">
                <div className="grid grid-cols-1 gap-4">
                  <UnavailableCard label="Profit margin" reason="Needs the cost of goods sold." />
                  <UnavailableCard label="Most profitable items" reason="Items have no cost price, so the margin on each can't be worked out. See revenue by item instead." />
                </div>
                <SectionCard title={tr("To calculate real profit, record")}>
                  <ol className="list-decimal space-y-2 ps-5 text-sm leading-relaxed text-muted-foreground">
                    <li>{tr("Purchases from suppliers (what was bought, at what price), or at least a cost rate for each item.")}</li>
                    <li>{tr("Monthly salaries, as an expense head in the Daily Cash Book.")}</li>
                    <li>{tr("Any other running cost paid from home or a personal account.")}</li>
                  </ol>
                </SectionCard>
              </div>
            </div>
            <Loaded state={monthly} rows={4}>
              {(m) => (
                <SectionCard title={tr("Monthly trend")} description={tr("Revenue and recorded expenses; the line is the share of revenue left after expenses")}>
                  <TrendChart
                    data={m.months.map((x) => ({ month: monthName(x.month), revenue: rs(x.revenue), expenses: rs(x.expenses), surplus: rs(x.surplusBeforeCost) }))}
                    xKey="month"
                    height={280}
                    series={[
                      { key: "revenue", label: "Revenue", color: "var(--chart-1)" },
                      { key: "expenses", label: "Expenses", color: "var(--chart-4)" },
                      { key: "surplus", label: "Surplus before cost of goods", color: "var(--chart-3)", type: "line" },
                    ]}
                  />
                </SectionCard>
              )}
            </Loaded>
          </div>
        );
      }}
    </Loaded>
  );
}
