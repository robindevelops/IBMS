"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { useData } from "@/lib/data/store";
import { downloadCSV } from "@/lib/download";
import { previousPeriod } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { type AccountBalance, accountBalances, profitAndLoss } from "@/lib/domain/journal";
import { round2, sum } from "@/lib/domain/money";
import { cn } from "@/lib/utils";
import { ACCOUNT_TYPE_LABELS } from "./journal-utils";

type Tab = "pl" | "bs" | "tb";

/** One line of a statement. `level` indents; `strong` is a subtotal. */
function Row({ label, value, compare, level = 0, strong, href, negative }: { label: ReactNode; value: number; compare?: number; level?: number; strong?: boolean; href?: string; negative?: boolean }) {
  const shown = negative ? -value : value;
  const prev = compare === undefined ? undefined : negative ? -compare : compare;
  return (
    <tr className={cn("border-b last:border-0", strong && "bg-muted/30 font-semibold")}>
      <td className="py-1.5 pe-3" style={{ paddingInlineStart: `${1 + level * 1.25}rem` }}>
        {href ? <Link href={href} className="hover:text-primary hover:underline">{label}</Link> : label}
      </td>
      <td className="px-4 py-1.5 text-end"><Money value={shown} colorize /></td>
      {prev !== undefined && <td className="px-4 py-1.5 text-end text-muted-foreground"><Money value={prev} colorize /></td>}
    </tr>
  );
}

function Statement({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
            {head.map((h, i) => (
              <th key={h} className={cn("py-2 font-medium", i === 0 ? "ps-4 pe-3 text-start" : "px-4 text-end")}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function FinancialReportsView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const [tab, setTab] = useState<Tab>("pl");
  const range = filter.range;
  const prevRange = previousPeriod(range);
  const accounts = state.ledgerAccounts;

  const pl = useMemo(() => profitAndLoss(derived.journal, accounts, range), [derived.journal, accounts, range]);
  const plPrev = useMemo(() => profitAndLoss(derived.journal, accounts, prevRange), [derived.journal, accounts, prevRange]);
  const prevBy = (lines: Array<{ code: string; amount: number }>, code: string) => lines.find((l) => l.code === code)?.amount ?? 0;

  // Cumulative balances up to the end of the period (balance sheet + trial balance).
  const cumulative = useMemo(() => accountBalances(derived.journal, accounts, { to: range.to }), [derived.journal, accounts, range.to]);
  const bs = useMemo(() => {
    const of = (t: AccountBalance["account"]["type"]) => cumulative.filter((b) => b.account.type === t && Math.abs(b.balance) >= 0.005);
    const assets = of("ASSET");
    const liabilities = of("LIABILITY");
    const equity = of("EQUITY");
    const retained = round2(sum(of("INCOME"), (b) => b.balance) - sum(of("EXPENSE"), (b) => b.balance));
    const totalAssets = round2(sum(assets, (b) => b.balance));
    const totalLiabilities = round2(sum(liabilities, (b) => b.balance));
    const totalEquity = round2(sum(equity, (b) => b.balance) + retained);
    return { assets, liabilities, equity, retained, totalAssets, totalLiabilities, totalEquity, diff: round2(totalAssets - totalLiabilities - totalEquity) };
  }, [cumulative]);
  const tb = cumulative.filter((b) => b.debit !== 0 || b.credit !== 0);
  const tbDr = round2(sum(tb, (b) => (b.debit > b.credit ? b.debit - b.credit : 0)));
  const tbCr = round2(sum(tb, (b) => (b.credit > b.debit ? b.credit - b.debit : 0)));

  const groupBy = (rows: AccountBalance[]) => {
    const m = new Map<string, AccountBalance[]>();
    for (const r of rows) m.set(r.account.group, [...(m.get(r.account.group) ?? []), r]);
    return [...m];
  };

  const exportCSV = () => {
    if (tab === "pl") {
      downloadCSV(`profit-and-loss-${range.from}-to-${range.to}`, [
        ["Profit & Loss", `${range.from} to ${range.to}`, `Previous: ${prevRange.from} to ${prevRange.to}`],
        ["Line", "Current", "Previous"],
        ...pl.revenueLines.map((l) => [l.name, l.amount, prevBy(plPrev.revenueLines, l.code)]),
        ["Gross revenue", pl.grossRevenue, plPrev.grossRevenue],
        ["Less: returns & discounts", -pl.discountsReturns, -plPrev.discountsReturns],
        ["Net revenue", pl.netRevenue, plPrev.netRevenue],
        ["Cost of goods sold", -pl.cogs, -plPrev.cogs],
        ["Shrinkage / variance", -pl.shrinkage, -plPrev.shrinkage],
        ["Gross profit", pl.grossProfit, plPrev.grossProfit],
        ["Other income", pl.otherIncome, plPrev.otherIncome],
        ...pl.expenseLines.map((l) => [l.name, -l.amount, -prevBy(plPrev.expenseLines, l.code)]),
        ["Total operating expenses", -pl.totalExpenses, -plPrev.totalExpenses],
        ["Net profit", pl.netProfit, plPrev.netProfit],
      ]);
    } else if (tab === "bs") {
      downloadCSV(`balance-sheet-${range.to}`, [
        ["Balance Sheet as at", range.to],
        ["Section", "Account", "Amount"],
        ...bs.assets.map((b) => ["Assets", `${b.account.code} ${b.account.name}`, b.balance]),
        ["Assets", "Total assets", bs.totalAssets],
        ...bs.liabilities.map((b) => ["Liabilities", `${b.account.code} ${b.account.name}`, b.balance]),
        ["Liabilities", "Total liabilities", bs.totalLiabilities],
        ...bs.equity.map((b) => ["Equity", `${b.account.code} ${b.account.name}`, b.balance]),
        ["Equity", "Retained earnings (profit to date)", bs.retained],
        ["Equity", "Total equity", bs.totalEquity],
      ]);
    } else {
      downloadCSV(`trial-balance-${range.to}`, [
        ["Trial Balance as at", range.to],
        ["Code", "Account", "Type", "Debit", "Credit"],
        ...tb.map((b) => [b.account.code, b.account.name, b.account.type, b.debit > b.credit ? round2(b.debit - b.credit) : 0, b.credit > b.debit ? round2(b.credit - b.debit) : 0]),
        ["", "Total", "", tbDr, tbCr],
      ]);
    }
  };

  const showCompare = filter.preset !== "all";

  return (
    <>
      <PageHeader
        title="Financial Reports"
        breadcrumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Financial Reports" }]}
        description="Management statements calculated from the journal. They are not audited accounts or tax returns."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button variant="outline" onClick={exportCSV}><Download /> Export CSV</Button>
            <Button variant="outline" onClick={() => window.print()}><Printer /> Print</Button>
          </>
        }
      />
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList className="no-print">
          <TabsTrigger value="pl">Profit &amp; Loss</TabsTrigger>
          <TabsTrigger value="bs">Balance Sheet</TabsTrigger>
          <TabsTrigger value="tb">Trial Balance</TabsTrigger>
        </TabsList>

        <TabsContent value="pl" className="print-area mt-3">
          <SectionCard
            title={`Profit & Loss — ${state.settings.businessName}`}
            description={`${formatDate(range.from)} to ${formatDate(range.to)}${showCompare ? ` · compared with ${formatDate(prevRange.from)} – ${formatDate(prevRange.to)}` : ""}`}
            contentClassName="p-0"
          >
            <Statement head={showCompare ? ["", "This period", "Previous period"] : ["", "Amount"]}>
              <Row label="Revenue" value={pl.grossRevenue} compare={showCompare ? plPrev.grossRevenue : undefined} strong />
              {pl.revenueLines.map((l) => (
                <Row key={l.code} label={l.name} value={l.amount} compare={showCompare ? prevBy(plPrev.revenueLines, l.code) : undefined} level={1} href={`/accounts/journal?account=${l.code}`} />
              ))}
              <Row label="Less: sales returns & discounts" value={pl.discountsReturns} compare={showCompare ? plPrev.discountsReturns : undefined} level={1} negative href="/accounts/journal?account=4190" />
              <Row label="Net revenue" value={pl.netRevenue} compare={showCompare ? plPrev.netRevenue : undefined} strong />
              <Row label="Cost of goods sold" value={pl.cogs} compare={showCompare ? plPrev.cogs : undefined} level={1} negative href="/accounts/journal?account=5100" />
              <Row label="Shrinkage, damage & count variance" value={pl.shrinkage} compare={showCompare ? plPrev.shrinkage : undefined} level={1} negative href="/accounts/journal?account=5200" />
              <Row label={`Gross profit (${pl.grossMarginPct.toFixed(1)}%)`} value={pl.grossProfit} compare={showCompare ? plPrev.grossProfit : undefined} strong />
              <Row label="Other income (loading, cutting, scrap)" value={pl.otherIncome} compare={showCompare ? plPrev.otherIncome : undefined} level={1} href="/accounts/journal?account=4300" />
              <Row label="Operating expenses" value={pl.totalExpenses} compare={showCompare ? plPrev.totalExpenses : undefined} negative strong />
              {pl.expenseLines.map((l) => (
                <Row key={l.code} label={l.name} value={l.amount} compare={showCompare ? prevBy(plPrev.expenseLines, l.code) : undefined} level={1} negative href={`/accounts/journal?account=${l.code}`} />
              ))}
              <tr className="border-t-2 bg-primary/5 text-base font-bold">
                <td className="py-2.5 ps-4 pe-3">Net profit ({pl.netMarginPct.toFixed(1)}%)</td>
                <td className="px-4 py-2.5 text-end"><Money value={pl.netProfit} colorize /></td>
                {showCompare && <td className="px-4 py-2.5 text-end text-muted-foreground"><Money value={plPrev.netProfit} colorize /></td>}
              </tr>
            </Statement>
          </SectionCard>
          <InfoNote className="mt-3">
            Cost of goods sold uses each product&apos;s moving-average cost at the time of sale. Owner drawings and income tax are not expenses and are not shown here. Machine service income appears as separate revenue lines per press.
          </InfoNote>
        </TabsContent>

        <TabsContent value="bs" className="print-area mt-3">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <SectionCard title="Assets" description={`As at ${formatDate(range.to)}`} contentClassName="p-0">
              <Statement head={["", "Amount"]}>
                {groupBy(bs.assets).map(([group, rows]) => (
                  <Fragment key={group}>
                    <Row label={group} value={sum(rows, (r) => r.balance)} strong />
                    {rows.map((b) => <Row key={b.account.code} label={`${b.account.code} · ${b.account.name}`} value={b.balance} level={1} href={`/accounts/journal?account=${b.account.code}`} />)}
                  </Fragment>
                ))}
                <tr className="border-t-2 bg-primary/5 font-bold">
                  <td className="py-2.5 ps-4 pe-3">Total assets</td>
                  <td className="px-4 py-2.5 text-end"><Money value={bs.totalAssets} /></td>
                </tr>
              </Statement>
            </SectionCard>
            <SectionCard title="Liabilities & equity" description={`As at ${formatDate(range.to)}`} contentClassName="p-0">
              <Statement head={["", "Amount"]}>
                <Row label="Liabilities" value={bs.totalLiabilities} strong />
                {bs.liabilities.map((b) => <Row key={b.account.code} label={`${b.account.code} · ${b.account.name}`} value={b.balance} level={1} href={`/accounts/journal?account=${b.account.code}`} />)}
                <Row label="Equity" value={bs.totalEquity} strong />
                {bs.equity.map((b) => <Row key={b.account.code} label={`${b.account.code} · ${b.account.name}`} value={b.balance} level={1} href={`/accounts/journal?account=${b.account.code}`} />)}
                <Row label="Retained earnings (profit to date)" value={bs.retained} level={1} />
                <tr className="border-t-2 bg-primary/5 font-bold">
                  <td className="py-2.5 ps-4 pe-3">Total liabilities &amp; equity</td>
                  <td className="px-4 py-2.5 text-end"><Money value={round2(bs.totalLiabilities + bs.totalEquity)} /></td>
                </tr>
              </Statement>
            </SectionCard>
          </div>
          <div className={cn("mt-3 flex items-center gap-2 rounded-md border px-3 py-2 text-sm", bs.diff === 0 ? "border-success/30 bg-success/5" : "border-destructive/30 bg-destructive/5")}>
            {bs.diff === 0 ? <CheckCircle2 className="size-4 text-success" /> : <CircleAlert className="size-4 text-destructive" />}
            {bs.diff === 0 ? "Assets equal liabilities plus equity." : <>Out of balance by <Money value={bs.diff} />.</>}
          </div>
          <InfoNote className="mt-3">Receivables and payables are shown net of advances. Fixed assets (press machines) have no opening value in the demo data, and depreciation is not calculated in this phase.</InfoNote>
        </TabsContent>

        <TabsContent value="tb" className="print-area mt-3">
          <SectionCard title="Trial Balance" description={`Closing balances as at ${formatDate(range.to)}`} contentClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th className="py-2 ps-4 pe-3 text-start font-medium">Code</th>
                    <th className="px-3 py-2 text-start font-medium">Account</th>
                    <th className="px-3 py-2 text-start font-medium">Type</th>
                    <th className="px-4 py-2 text-end font-medium">Debit</th>
                    <th className="px-4 py-2 text-end font-medium">Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {tb.map((b) => {
                    const net = round2(b.debit - b.credit);
                    return (
                      <tr key={b.account.code} className="border-b last:border-0">
                        <td className="num py-1.5 ps-4 pe-3 text-muted-foreground">{b.account.code}</td>
                        <td className="px-3 py-1.5"><Link href={`/accounts/journal?account=${b.account.code}`} className="hover:text-primary hover:underline">{b.account.name}</Link></td>
                        <td className="px-3 py-1.5 text-xs text-muted-foreground">{ACCOUNT_TYPE_LABELS[b.account.type]}</td>
                        <td className="px-4 py-1.5 text-end"><Money value={net > 0 ? net : 0} hideZero /></td>
                        <td className="px-4 py-1.5 text-end"><Money value={net < 0 ? -net : 0} hideZero /></td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 bg-muted/30 font-semibold">
                    <td className="py-2 ps-4 pe-3" colSpan={3}>Total</td>
                    <td className="px-4 py-2 text-end"><Money value={tbDr} /></td>
                    <td className="px-4 py-2 text-end"><Money value={tbCr} /></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </SectionCard>
          <div className={cn("mt-3 flex items-center gap-2 rounded-md border px-3 py-2 text-sm", round2(tbDr - tbCr) === 0 ? "border-success/30 bg-success/5" : "border-destructive/30 bg-destructive/5")}>
            {round2(tbDr - tbCr) === 0 ? <CheckCircle2 className="size-4 text-success" /> : <CircleAlert className="size-4 text-destructive" />}
            {round2(tbDr - tbCr) === 0 ? "Debits equal credits." : <>Debits and credits differ by <Money value={round2(tbDr - tbCr)} />.</>}
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}
