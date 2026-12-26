"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { TrendChart } from "@/components/charts/charts";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { rs } from "@/lib/api/money";
import { useApi } from "@/lib/api/use-api";
import { tr } from "@/lib/i18n";
import { BillStateBadge, Loaded, PARTY_LABELS, displayPhone } from "@/features/record-book/common";
import type { PartyType, PaymentState } from "@/lib/api/types";
import { dayName, monthName, rangeLabel, rangeQuery } from "../period";
import type { CustomerDetail, CustomerRow, Customers, Range } from "../types";
import { pct } from "../ui";

const typeLabel = (t: string) => (t === "WALK_IN" ? "Walk-in" : (PARTY_LABELS[t as PartyType] ?? t));

export function CustomersSection({ range }: { range: Range }) {
  const state = useApi<Customers>(`/reports/financial/customers?${rangeQuery(range)}`);
  const [open, setOpen] = useState<string | null>(null);
  const columns: Column<CustomerRow>[] = [
    {
      id: "name",
      header: "Customer",
      cell: (r) => (
        <button type="button" onClick={() => setOpen(r.id)} className="block max-w-[220px] text-start">
          <span className="block truncate font-medium hover:underline">{tr(r.name)}</span>
          <span className="block text-xs text-muted-foreground">{tr(typeLabel(r.type))}</span>
        </button>
      ),
      sortValue: (r) => r.name,
      exportValue: (r) => r.name,
    },
    { id: "billed", header: "Billed", align: "right", cell: (r) => <Money value={rs(r.billed)} decimals={0} hideZero />, sortValue: (r) => rs(r.billed) },
    { id: "collected", header: "Collected", align: "right", cell: (r) => <Money value={rs(r.collected)} decimals={0} hideZero />, sortValue: (r) => rs(r.collected) },
    { id: "start", header: "Owed at start", align: "right", cell: (r) => <Money value={rs(r.balanceStart)} decimals={0} hideZero colorize />, sortValue: (r) => rs(r.balanceStart), hideBelow: "lg" },
    { id: "end", header: "Owed at end", align: "right", cell: (r) => <Money value={rs(r.balanceEnd)} decimals={0} hideZero colorize className={rs(r.balanceEnd) > 0 ? "font-semibold text-destructive" : undefined} />, sortValue: (r) => rs(r.balanceEnd) },
    { id: "partial", header: "Part-paid bills", align: "right", cell: (r) => <span className="num">{r.partialBills || "—"}</span>, sortValue: (r) => r.partialBills, hideBelow: "md" },
    { id: "oldest", header: "Oldest unpaid bill", cell: (r) => <span className="num text-muted-foreground">{r.oldestPendingBill ? dayName(r.oldestPendingBill) : "—"}</span>, sortValue: (r) => r.oldestPendingBill ?? "9999", hideBelow: "xl" },
    { id: "last", header: "Last payment", cell: (r) => <span className="num text-muted-foreground">{r.lastPayment ? dayName(r.lastPayment) : "—"}</span>, sortValue: (r) => r.lastPayment ?? "", hideBelow: "lg" },
  ];
  return (
    <Loaded state={state} rows={8}>
      {(c) => {
        const topOwing = c.customers.filter((x) => !x.isWalkIn && rs(x.balanceEnd) > 0).sort((a, b) => rs(b.balanceEnd) - rs(a.balanceEnd)).slice(0, 8);
        const topRevenue = c.customers.filter((x) => rs(x.billed) > 0).sort((a, b) => rs(b.billed) - rs(a.billed)).slice(0, 8);
        const agingTotal = c.aging.reduce((s, a) => s + rs(a.amount), 0);
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label="Customers owe us" value={<Money value={rs(c.totals.receivableEnd)} decimals={0} className="text-destructive" />} note={`${c.totals.owingCustomers} customers · was Rs ${Math.round(rs(c.totals.receivableStart)).toLocaleString("en-US")} at the start`} />
              <Tile label="Collected in the period" value={<Money value={rs(c.totals.collected)} decimals={0} />} note={`Against Rs ${Math.round(rs(c.totals.billed)).toLocaleString("en-US")} billed`} />
              <Tile label="Customers who bought" value={<span className="num">{c.totals.activeCustomers}</span>} note="Billed or paid in the period (walk-in counted once)" />
              <Tile label="Advances held" value={<Money value={rs(c.totals.advancesEnd)} decimals={0} />} note="Customers who paid ahead" />
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <SectionCard title={tr("Highest balances owed")} action={<Button asChild variant="ghost" size="sm"><Link href="/customers/outstanding">{tr("Who owes us")} <ArrowRight className="rtl:rotate-180" /></Link></Button>} contentClassName="p-0">
                <RankTable rows={topOwing} value={(r) => r.balanceEnd} onOpen={setOpen} empty="No customer owes anything at the period end." danger />
              </SectionCard>
              <SectionCard title={tr("Top customers by revenue")} contentClassName="p-0">
                <RankTable rows={topRevenue} value={(r) => r.billed} onOpen={setOpen} empty="No bills in this period." />
              </SectionCard>
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              <SectionCard title={tr("What customers owe, month by month")} description={tr("Total owed at each month end, with that month's billing and collections")} className="xl:col-span-3">
                <TrendChart
                  data={c.trend.map((t) => ({ month: monthName(t.month), billed: rs(t.billed), collected: rs(t.collected), owed: rs(t.receivable) }))}
                  xKey="month"
                  height={280}
                  series={[
                    { key: "billed", label: "Billed", color: "var(--chart-1)" },
                    { key: "collected", label: "Collected", color: "var(--chart-2)" },
                    { key: "owed", label: "Owed at month end", color: "var(--chart-5)", type: "line" },
                  ]}
                />
              </SectionCard>
              <SectionCard title={tr("How long bills have been unpaid")} description={tr(`Pending on bills today, by bill age · Rs ${Math.round(agingTotal).toLocaleString("en-US")}`)} className="xl:col-span-2">
                <ul className="space-y-3">
                  {c.aging.map((a) => (
                    <li key={a.bucket}>
                      <div className="flex justify-between text-sm">
                        <span>{tr(`${a.bucket} days`)} <span className="text-xs text-muted-foreground">· {a.bills} {tr(a.bills === 1 ? "bill" : "bills")}</span></span>
                        <Money value={rs(a.amount)} decimals={0} className={a.bucket === "90+" && rs(a.amount) > 0 ? "font-semibold text-destructive" : "font-medium"} />
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                        <div className={a.bucket === "90+" ? "h-full bg-destructive/70" : a.bucket === "61-90" ? "h-full bg-warning/80" : "h-full bg-foreground/60"} style={{ width: `${agingTotal ? (rs(a.amount) / agingTotal) * 100 : 0}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                  {c.overdue.customersWithTerms === 0
                    ? tr("No customer has payment terms set, so “overdue” can't be judged; bill age is shown instead. Opening balances from the paper khata are not on bills and are not aged.")
                    : tr(`Overdue by agreed terms: Rs ${Math.round(rs(c.overdue.amount)).toLocaleString("en-US")} on ${c.overdue.bills} bills from ${c.overdue.customers} customers (${c.overdue.customersWithTerms} customers have terms set).`)}
                </p>
              </SectionCard>
            </div>

            {c.partialPayers.length > 0 && (
              <SectionCard title={tr("Customers who often pay part of a bill")} description={tr("Bills from the period that are still partly paid today")} contentClassName="p-0">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>{tr("Customer")}</TableHead>
                      <TableHead className="text-end">{tr("Bills")}</TableHead>
                      <TableHead className="text-end">{tr("Part-paid")}</TableHead>
                      <TableHead className="text-end">{tr("Share of their bills")}</TableHead>
                      <TableHead className="text-end">{tr("Owed at end")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {c.partialPayers.map((p) => (
                      <TableRow key={p.id} className="cursor-pointer" onClick={() => setOpen(p.id)}>
                        <TableCell className="font-medium">{tr(p.name)}</TableCell>
                        <TableCell className="num text-end">{p.bills}</TableCell>
                        <TableCell className="num text-end">{p.partialBills}</TableCell>
                        <TableCell className="num text-end">{pct(p.partialShare)}</TableCell>
                        <TableCell className="text-end"><Money value={rs(p.balanceEnd)} decimals={0} colorize /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </SectionCard>
            )}

            <SectionCard title={tr("All customers in the period")} description={tr("Select a customer for their financial history")} contentClassName="p-0">
              <DataTable
                data={c.customers}
                columns={columns}
                getRowId={(r) => r.id}
                searchText={(r) => `${r.name} ${r.code}`}
                searchPlaceholder={tr("Search customers…")}
                defaultSort={{ id: "end", desc: true }}
                filters={[
                  {
                    id: "balance",
                    label: "Balance",
                    options: [
                      { value: "owes", label: "Owes us" },
                      { value: "advance", label: "Paid ahead" },
                      { value: "clear", label: "Clear" },
                    ],
                    predicate: (r, v) => (v === "owes" ? rs(r.balanceEnd) > 0 : v === "advance" ? rs(r.balanceEnd) < 0 : rs(r.balanceEnd) === 0),
                  },
                ]}
                exportFileName="customers-financial"
                pageSize={15}
                dense
                emptyTitle={tr("No customer activity in this period")}
              />
            </SectionCard>
            <CustomerSheet id={open} range={range} onClose={() => setOpen(null)} />
          </div>
        );
      }}
    </Loaded>
  );
}

function RankTable({ rows, value, onOpen, empty, danger }: { rows: CustomerRow[]; value: (r: CustomerRow) => string; onOpen: (id: string) => void; empty: string; danger?: boolean }) {
  if (!rows.length) return <p className="p-6 text-center text-sm text-muted-foreground">{tr(empty)}</p>;
  const max = Math.max(...rows.map((r) => rs(value(r))));
  return (
    <ul className="divide-y divide-border/70">
      {rows.map((r, i) => (
        <li key={r.id}>
          <button type="button" onClick={() => onOpen(r.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-start transition-colors hover:bg-muted/60">
            <span className="num w-5 text-xs text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{tr(r.name)}</span>
              <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted">
                <span className={danger ? "block h-full bg-destructive/60" : "block h-full bg-foreground/60"} style={{ width: `${max ? (rs(value(r)) / max) * 100 : 0}%` }} />
              </span>
            </span>
            <Money value={rs(value(r))} decimals={0} className={danger ? "font-semibold text-destructive" : "font-semibold"} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Tile({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-muted/70 p-1">
      <div className="rounded-xl border border-border/70 bg-card p-4">
        <div className="label-mono">{tr(label)}</div>
        <div className="mt-1.5 text-xl font-semibold">{value}</div>
      </div>
      {note && <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">{tr(note)}</p>}
    </div>
  );
}

function CustomerSheet({ id, range, onClose }: { id: string | null; range: Range; onClose: () => void }) {
  const state = useApi<CustomerDetail>(id ? `/reports/financial/customers/${id}?${rangeQuery(range)}` : null);
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <Loaded state={state} rows={5}>
          {(d) => (
            <>
              <SheetHeader>
                <SheetTitle>{tr(d.customer.name)}</SheetTitle>
                <SheetDescription>
                  {tr(typeLabel(d.customer.type))}
                  {d.customer.phone ? ` · ${displayPhone(d.customer.phone)}` : ""} · {tr(rangeLabel(range))}
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-5 px-4 pb-6">
                <div>
                  <h3 className="label-mono mb-2">{tr("Billed, paid and balance by month")}</h3>
                  <TrendChart
                    data={d.trend.map((t) => ({ month: monthName(t.month), billed: rs(t.billed), collected: rs(t.collected), balance: rs(t.balance) }))}
                    xKey="month"
                    height={220}
                    series={[
                      { key: "billed", label: "Billed", color: "var(--chart-1)" },
                      { key: "collected", label: "Paid", color: "var(--chart-2)" },
                      { key: "balance", label: "Balance", color: "var(--chart-5)", type: "line" },
                    ]}
                  />
                </div>
                <div>
                  <h3 className="label-mono mb-2">{tr("Bills in the period")}</h3>
                  {d.bills.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{tr("No bills in this period.")}</p>
                  ) : (
                    <ul className="divide-y divide-border/70 text-sm">
                      {d.bills.map((b) => (
                        <li key={b.id} className="flex items-center gap-3 py-2">
                          <Link href={`/bills/${b.id}`} className="num font-medium hover:underline">{b.number}</Link>
                          <span className="num flex-1 text-xs text-muted-foreground">{dayName(b.date)}</span>
                          <Money value={rs(b.total)} decimals={0} />
                          <BillStateBadge state={b.state as PaymentState} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <h3 className="label-mono mb-2">{tr("Payments in the period")}</h3>
                  {d.payments.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{tr("No payments in this period.")}</p>
                  ) : (
                    <ul className="divide-y divide-border/70 text-sm">
                      {d.payments.map((p) => (
                        <li key={p.id} className="flex items-center gap-3 py-2">
                          <Link href={`/sales/payments/${p.id}`} className="num font-medium hover:underline">{p.number}</Link>
                          <span className="num flex-1 text-xs text-muted-foreground">{dayName(p.date)} · {tr((p.methods ?? "").replace(/_/g, " ").toLowerCase())}</span>
                          <Money value={rs(p.amount)} decimals={0} className="font-medium" />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {!d.customer.isWalkIn && (
                  <Button asChild className="w-full">
                    <Link href={`/customers/${d.customer.id}`}>{tr("Open the full khata")}</Link>
                  </Button>
                )}
                {d.customer.isWalkIn && <InfoNote>{tr("Walk-in counter sales are paid in full at the counter, so there is no khata.")}</InfoNote>}
              </div>
            </>
          )}
        </Loaded>
      </SheetContent>
    </Sheet>
  );
}
