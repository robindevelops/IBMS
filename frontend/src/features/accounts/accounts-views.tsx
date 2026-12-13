"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeftRight, Banknote, CheckCircle2, CircleAlert, HandCoins, Landmark, Plus, Scale, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrendChart } from "@/components/charts/charts";
import { AgingTable, type AgingRow } from "@/components/business/aging-table";
import { PaymentDialog } from "@/components/business/payment-dialog";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { cashAndBank } from "@/lib/data/selectors";
import { DEMO_TODAY, addMonths, isWithin, monthKey, monthLabel, resolvePreset, startOfMonth } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { ACCOUNTS, accountBalances, balanceOf, isBalanced, profitAndLoss } from "@/lib/domain/journal";
import { round2, sum } from "@/lib/domain/money";
import { cn } from "@/lib/utils";
import type { AccountTransfer, MoneyAccount } from "@/types/domain";
import { type AccountLedgerRow, SOURCE_LABELS, accountLedger, entryTotal, sourceHref } from "./journal-utils";
import { TransferDialog } from "./transfer-dialog";

/* ------------------------------------------------------------------ */
/* Overview                                                           */
/* ------------------------------------------------------------------ */

export function AccountsOverviewView() {
  const { state, derived } = useData();
  const money = useMemo(() => cashAndBank(state, derived), [state, derived]);
  const month = resolvePreset("this_month");
  const pnl = useMemo(() => profitAndLoss(derived.journal, state.ledgerAccounts, month), [derived.journal, state.ledgerAccounts, month]);

  // Books checks: the journal must balance and the control accounts must match the party ledgers.
  const checks = useMemo(() => {
    const unbalanced = derived.journal.filter((e) => !isBalanced(e)).length;
    const tb = accountBalances(derived.journal, state.ledgerAccounts);
    const dr = round2(sum(tb, (b) => b.debit));
    const cr = round2(sum(tb, (b) => b.credit));
    const arGL = balanceOf(derived.journal, ACCOUNTS.AR);
    const apGL = balanceOf(derived.journal, ACCOUNTS.AP, undefined, false);
    return {
      unbalanced,
      tbDiff: round2(dr - cr),
      arDiff: round2(arGL - derived.receivables.total),
      apDiff: round2(apGL - derived.payables.total),
      arGL,
      apGL,
    };
  }, [derived, state.ledgerAccounts]);

  // Money in/out of cash & bank per month (own-account transfers excluded).
  const flow = useMemo(() => {
    const codes = new Set(state.moneyAccounts.map((a) => a.code));
    const from = startOfMonth(addMonths(DEMO_TODAY, -5));
    const byMonth = new Map<string, { inflow: number; outflow: number }>();
    for (let i = 5; i >= 0; i--) byMonth.set(monthKey(addMonths(DEMO_TODAY, -i)), { inflow: 0, outflow: 0 });
    for (const e of derived.journal) {
      if (e.date < from || e.sourceType === "TRANSFER" || e.sourceType === "OPENING") continue;
      const m = byMonth.get(monthKey(e.date));
      if (!m) continue;
      for (const l of e.lines) {
        if (!codes.has(l.accountCode)) continue;
        m.inflow += l.debit;
        m.outflow += l.credit;
      }
    }
    return [...byMonth].map(([k, v]) => ({ month: monthLabel(k), inflow: round2(v.inflow), outflow: round2(v.outflow), net: round2(v.inflow - v.outflow) }));
  }, [derived.journal, state.moneyAccounts]);

  const recent = derived.journal.slice(-8).reverse();
  const allGood = checks.unbalanced === 0 && checks.tbDiff === 0 && Math.abs(checks.arDiff) < 1 && Math.abs(checks.apDiff) < 1;

  return (
    <>
      <PageHeader
        title="Accounts"
        description="Cash, bank, receivables and payables. Every figure is calculated from the journal; nothing is typed in by hand."
        actions={
          <>
            <TransferDialog trigger={<Button variant="outline"><ArrowLeftRight /> Transfer</Button>} />
            <Button asChild>
              <Link href="/accounts/financial-reports"><Scale /> Financial reports</Link>
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Cash in hand" icon={Wallet} emphasis="primary" value={<Money value={money.cash} decimals={0} />} hint="Main counter + petty cash" href="/accounts/cash" />
        <StatCard label="Bank balance" icon={Landmark} emphasis="primary" value={<Money value={money.bank} decimals={0} />} hint={`${state.moneyAccounts.filter((a) => a.kind === "BANK").length} bank accounts`} href="/accounts/bank" />
        <StatCard label="Receivables" icon={HandCoins} emphasis="warning" value={<Money value={derived.receivables.total} decimals={0} />} hint="Customers owe us" href="/accounts/receivables" />
        <StatCard label="Payables" icon={Banknote} emphasis="danger" value={<Money value={derived.payables.total} decimals={0} />} hint="We owe suppliers" href="/accounts/payables" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Cash & bank movement" description="Money received vs paid out, last 6 months (transfers between own accounts excluded)" className="lg:col-span-2">
          <TrendChart
            data={flow}
            xKey="month"
            series={[
              { key: "inflow", label: "Money in", color: "var(--chart-2)" },
              { key: "outflow", label: "Money out", color: "var(--chart-5)" },
              { key: "net", label: "Net", type: "line", color: "var(--chart-1)" },
            ]}
          />
        </SectionCard>
        <SectionCard title="This month" description={`${formatDate(month.from)} – ${formatDate(month.to)}`} action={<Link href="/accounts/financial-reports" className="text-xs text-primary hover:underline">Full P&amp;L</Link>}>
          <dl className="space-y-2 text-sm">
            {[
              ["Net revenue", pnl.netRevenue],
              ["Cost of goods sold", -pnl.cogs],
              ["Gross profit", pnl.grossProfit],
              ["Operating expenses", -pnl.totalExpenses],
            ].map(([label, v]) => (
              <div key={label as string} className="flex justify-between">
                <dt className="text-muted-foreground">{label}</dt>
                <dd><Money value={v as number} decimals={0} colorize /></dd>
              </div>
            ))}
            <div className="flex justify-between border-t pt-2 font-semibold">
              <dt>Net profit</dt>
              <dd><Money value={pnl.netProfit} decimals={0} colorize /></dd>
            </div>
          </dl>
          <div className={cn("mt-4 rounded-md border px-3 py-2 text-xs", allGood ? "border-success/30 bg-success/5" : "border-destructive/30 bg-destructive/5")}>
            <div className="mb-1 flex items-center gap-1.5 font-medium">
              {allGood ? <CheckCircle2 className="size-3.5 text-success" /> : <CircleAlert className="size-3.5 text-destructive" />}
              Books check
            </div>
            <ul className="space-y-0.5 text-muted-foreground">
              <li>{checks.unbalanced === 0 ? "All journal entries balance" : `${checks.unbalanced} unbalanced entries`}</li>
              <li>{checks.tbDiff === 0 ? "Trial balance: debits = credits" : `Trial balance off by ${checks.tbDiff}`}</li>
              <li>{Math.abs(checks.arDiff) < 1 ? "Receivables match customer khata" : `Receivables differ from khata by ${checks.arDiff}`}</li>
              <li>{Math.abs(checks.apDiff) < 1 ? "Payables match supplier ledgers" : `Payables differ from ledgers by ${checks.apDiff}`}</li>
            </ul>
          </div>
        </SectionCard>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Cash & bank accounts" contentClassName="p-0">
          <ul className="divide-y">
            {money.accounts.map(({ account, balance }) => (
              <li key={account.id}>
                <Link href={account.kind === "CASH" ? `/accounts/cash?account=${account.id}` : `/accounts/bank?account=${account.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-muted/50">
                  <span className="flex min-w-0 items-center gap-2">
                    {account.kind === "CASH" ? <Wallet className="size-4 text-muted-foreground" /> : <Landmark className="size-4 text-muted-foreground" />}
                    <span className="truncate">{account.name}</span>
                  </span>
                  <Money value={balance} decimals={0} colorize className="font-medium" />
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard title="Latest journal entries" className="lg:col-span-2" contentClassName="p-0" action={<Link href="/accounts/journal" className="text-xs text-primary hover:underline">All entries</Link>}>
          <ul className="divide-y">
            {recent.map((e) => (
              <li key={e.id}>
                <Link href={`/accounts/journal/${e.id}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-2 text-sm hover:bg-muted/50">
                  <span className="num text-xs text-muted-foreground">{e.number}</span>
                  <span className="min-w-0">
                    <span className="block truncate">{e.memo || SOURCE_LABELS[e.sourceType]}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(e.date)} · {SOURCE_LABELS[e.sourceType] ?? e.sourceType} {e.sourceNumber !== "OPENING" ? e.sourceNumber : ""}</span>
                  </span>
                  <Money value={entryTotal(e)} decimals={0} className="font-medium" />
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Cash / Bank accounts                                               */
/* ------------------------------------------------------------------ */

export function CashAccountsView({ initialAccountId }: { initialAccountId?: string }) {
  return <MoneyAccountsView kind="CASH" initialAccountId={initialAccountId} />;
}

export function BankAccountsView({ initialAccountId }: { initialAccountId?: string }) {
  return <MoneyAccountsView kind="BANK" initialAccountId={initialAccountId} />;
}

function MoneyAccountsView({ kind, initialAccountId }: { kind: MoneyAccount["kind"]; initialAccountId?: string }) {
  const { state, derived } = useData();
  const accounts = state.moneyAccounts.filter((a) => a.kind === kind);
  const [selectedId, setSelectedId] = useState(() => (accounts.some((a) => a.id === initialAccountId) ? initialAccountId! : (accounts[0]?.id ?? "")));
  const [filter, setFilter] = useDateFilter("this_month");
  const selected = accounts.find((a) => a.id === selectedId) ?? accounts[0];
  const isCash = kind === "CASH";
  const title = isCash ? "Cash Accounts" : "Bank Accounts";

  const balances = useMemo(() => new Map(accounts.map((a) => [a.id, balanceOf(derived.journal, a.code)])), [accounts, derived.journal]);
  const statement = useMemo(() => (selected ? accountLedger(derived.journal, selected.code, true, filter.range) : null), [derived.journal, selected, filter.range]);
  const ids = new Set(accounts.map((a) => a.id));
  const transfers = state.transfers.filter((t) => (ids.has(t.fromAccountId) || ids.has(t.toAccountId)) && isWithin(t.date, filter.range));

  const columns: Column<AccountLedgerRow>[] = [
    { id: "date", header: "Date", cell: (r) => formatDate(r.entry.date), sortValue: (r) => `${r.entry.date}${r.entry.number}` },
    { id: "je", header: "Entry", cell: (r) => <Link href={`/accounts/journal/${r.entry.id}`} className="num text-xs text-primary hover:underline">{r.entry.number}</Link>, exportValue: (r) => r.entry.number, hideBelow: "lg" },
    {
      id: "memo",
      header: "Details",
      cell: (r) => {
        const href = sourceHref(r.entry, state);
        return (
          <div className="min-w-0">
            <div className="truncate">{r.entry.memo}</div>
            <div className="text-xs text-muted-foreground">
              {SOURCE_LABELS[r.entry.sourceType] ?? r.entry.sourceType}{" "}
              {href ? <Link href={href} className="num text-primary hover:underline">{r.entry.sourceNumber}</Link> : <span className="num">{r.entry.sourceNumber !== "OPENING" ? r.entry.sourceNumber : ""}</span>}
            </div>
          </div>
        );
      },
      exportValue: (r) => `${r.entry.memo} (${r.entry.sourceNumber})`,
    },
    { id: "in", header: "Money in", cell: (r) => <Money value={r.debit} hideZero className="text-success" />, sortValue: (r) => r.debit, align: "right" },
    { id: "out", header: "Money out", cell: (r) => <Money value={r.credit} hideZero className="text-destructive" />, sortValue: (r) => r.credit, align: "right" },
    { id: "balance", header: "Balance", cell: (r) => <Money value={r.balance} colorize className="font-medium" />, align: "right" },
  ];
  const filters: FilterDef<AccountLedgerRow>[] = [
    { id: "dir", label: "Direction", options: [{ value: "in", label: "Money in" }, { value: "out", label: "Money out" }], predicate: (r, v) => (v === "in" ? r.debit > 0 : r.credit > 0) },
    { id: "src", label: "Type", options: Object.entries(SOURCE_LABELS).filter(([k]) => k !== "SALES_RETURN" && k !== "PURCHASE_RETURN" && k !== "STOCK_ADJUSTMENT" && k !== "SALES_INVOICE" && k !== "PURCHASE").map(([value, label]) => ({ value, label })), predicate: (r, v) => r.entry.sourceType === v },
  ];

  const transferColumns: Column<AccountTransfer>[] = [
    { id: "number", header: "Transfer #", cell: (t) => <span className="num font-medium">{t.number}{t.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (t) => t.number },
    { id: "date", header: "Date", cell: (t) => formatDate(t.date), sortValue: (t) => t.date },
    { id: "from", header: "From", cell: (t) => derived.accountById.get(t.fromAccountId)?.name ?? "—" },
    { id: "to", header: "To", cell: (t) => derived.accountById.get(t.toAccountId)?.name ?? "—" },
    { id: "ref", header: "Reference", cell: (t) => t.reference || <span className="text-muted-foreground">—</span>, exportValue: (t) => t.reference, hideBelow: "md" },
    { id: "amount", header: "Amount", cell: (t) => <Money value={t.amount} className="font-medium" />, sortValue: (t) => t.amount, align: "right" },
  ];

  return (
    <>
      <PageHeader
        title={title}
        breadcrumbs={[{ label: "Accounts", href: "/accounts" }, { label: title }]}
        description={isCash ? "Cash at the counter and petty cash. The balance is calculated from receipts, payments, expenses and transfers." : "Business bank accounts. Account numbers are masked demo values."}
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            {!isCash && <FutureFeatureButton feature="Bank reconciliation" size="default">Reconcile</FutureFeatureButton>}
            <FutureFeatureButton feature={`Adding a new ${isCash ? "cash" : "bank"} account`} size="default"><Plus /> Add account</FutureFeatureButton>
            <TransferDialog defaultFromId={selected?.id} trigger={<Button><ArrowLeftRight /> Transfer</Button>} />
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setSelectedId(a.id)}
            aria-pressed={a.id === selected?.id}
            className={cn("min-w-0 rounded-lg border bg-card p-4 text-start shadow-xs transition-colors hover:border-primary/50", a.id === selected?.id && "border-primary ring-2 ring-primary/20")}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-medium">
                {isCash ? <Wallet className="size-4 text-muted-foreground" /> : <Landmark className="size-4 text-muted-foreground" />}
                {a.name}
              </span>
              <span className="num text-xs text-muted-foreground">GL {a.code}</span>
            </div>
            <Money value={balances.get(a.id) ?? 0} decimals={0} colorize className="mt-2 block text-xl font-semibold tracking-tight lg:text-2xl" />
            <div className="mt-1 text-xs text-muted-foreground">{a.kind === "BANK" ? `${a.bankName} · ${a.accountNumber}` : "Physical cash"} · balance as of {formatDate(DEMO_TODAY)}</div>
          </button>
        ))}
      </div>

      <Tabs defaultValue="statement">
        <TabsList>
          <TabsTrigger value="statement">Statement</TabsTrigger>
          <TabsTrigger value="transfers">Transfers ({transfers.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="statement" className="mt-3 space-y-3">
          {statement && selected && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Opening balance" value={<Money value={statement.opening} decimals={0} colorize />} hint={`On ${formatDate(filter.range.from)}`} />
                <StatCard label="Money in" emphasis="success" value={<Money value={statement.totalDebit} decimals={0} />} />
                <StatCard label="Money out" emphasis="danger" value={<Money value={statement.totalCredit} decimals={0} />} />
                <StatCard label="Closing balance" emphasis="primary" value={<Money value={statement.closing} decimals={0} colorize />} hint={`On ${formatDate(filter.range.to)}`} />
              </div>
              <DataTable
                key={selected.id}
                data={statement.rows}
                columns={columns}
                getRowId={(r) => r.entry.id}
                searchText={(r) => `${r.entry.memo} ${r.entry.sourceNumber} ${r.entry.number}`}
                searchPlaceholder="Search details, document # or entry #…"
                filters={filters}
                defaultSort={{ id: "date" }}
                pageSize={25}
                exportFileName={`statement-${selected.code}`}
                emptyTitle="No movements in this period"
                footer={(rows) => ({ date: <span className="text-xs">{rows.length} shown</span>, in: <Money value={sum(rows, (r) => r.debit)} className="font-semibold" />, out: <Money value={sum(rows, (r) => r.credit)} className="font-semibold" /> })}
              />
              <InfoNote>Running balance follows date order. Filtering or re-sorting the table does not change the balances shown, which always include every movement up to that row.</InfoNote>
            </>
          )}
        </TabsContent>
        <TabsContent value="transfers" className="mt-3">
          <DataTable data={transfers} columns={transferColumns} getRowId={(t) => t.id} searchText={(t) => `${t.number} ${t.reference}`} defaultSort={{ id: "date", desc: true }} exportFileName={`transfers-${kind.toLowerCase()}`} emptyTitle="No transfers in this period" footer={(rows) => ({ amount: <Money value={sum(rows, (t) => t.amount)} className="font-semibold" /> })} />
        </TabsContent>
      </Tabs>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Receivables / Payables                                             */
/* ------------------------------------------------------------------ */

function bucketTotals(rows: AgingRow[]) {
  return {
    current: sum(rows, (r) => r.aging.current),
    d31: sum(rows, (r) => r.aging.d31_60),
    d61: sum(rows, (r) => r.aging.d61_90),
    d90: sum(rows, (r) => r.aging.over90),
  };
}

function AgingSummary({ rows, total }: { rows: AgingRow[]; total: number }) {
  const b = bucketTotals(rows);
  const pct = (v: number) => (total ? `${((v / total) * 100).toFixed(1)}%` : "—");
  const items: Array<[string, number, string]> = [
    ["0–30 days", b.current, "bg-success"],
    ["31–60 days", b.d31, "bg-info"],
    ["61–90 days", b.d61, "bg-warning"],
    ["Over 90 days", b.d90, "bg-destructive"],
  ];
  return (
    <SectionCard title="Ageing" description="Unsettled amounts by age, oldest bills settled first (FIFO)" className="mb-4">
      <div className="mb-3 flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label="Ageing split">
        {items.map(([label, v, color]) => (v > 0 ? <div key={label} className={color} style={{ width: `${(v / (total || 1)) * 100}%` }} title={`${label}: ${pct(v)}`} /> : null))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map(([label, v, color]) => (
          <div key={label}>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn("size-2 rounded-sm", color)} />{label}</div>
            <Money value={v} decimals={0} className="mt-0.5 block text-lg font-semibold" />
            <div className="text-xs text-muted-foreground">{pct(v)}</div>
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

function ControlCheck({ label, gl, subledger, code }: { label: string; gl: number; subledger: number; code: string }) {
  const diff = round2(gl - subledger);
  return (
    <InfoNote tone={Math.abs(diff) < 1 ? "info" : "warning"} className="mb-4">
      {label} control account (GL {code}) <Money value={gl} decimals={0} className="font-medium" /> vs. total of party ledgers <Money value={subledger} decimals={0} className="font-medium" />:{" "}
      {Math.abs(diff) < 1 ? "they agree." : <>difference of <Money value={diff} /> — investigate before closing the period.</>}
    </InfoNote>
  );
}

export function ReceivablesView() {
  const { state, derived } = useData();
  const rows = useMemo<AgingRow[]>(
    () =>
      state.customers
        .filter((c) => !c.isWalkIn)
        .map((c) => ({ c, pos: derived.receivables.byCustomer.get(c.id) }))
        .filter(({ pos }) => (pos?.balance ?? 0) > 0.5)
        .map(({ c, pos }) => ({ id: c.id, name: c.businessName, code: c.code, phone: c.phone, href: `/customers/${c.id}`, balance: pos!.balance, aging: pos!.aging, lastActivity: pos!.lastActivity })),
    [state.customers, derived.receivables],
  );
  const advances = state.customers.filter((c) => (derived.receivables.byCustomer.get(c.id)?.balance ?? 0) < -0.5);
  const total = sum(rows, (r) => r.balance);
  const overLimit = state.customers.filter((c) => c.creditLimit > 0 && (derived.receivables.byCustomer.get(c.id)?.balance ?? 0) > c.creditLimit).length;
  return (
    <>
      <PageHeader title="Receivables" breadcrumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Receivables" }]} description="Money customers owe the business, from their khata ledgers." />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total receivable" emphasis="warning" value={<Money value={total} decimals={0} />} hint={`${rows.length} customers with a balance`} />
        <StatCard label="Customer advances" value={<Money value={-sum(advances, (c) => derived.receivables.byCustomer.get(c.id)?.balance ?? 0)} decimals={0} />} hint={`${advances.length} customers paid ahead`} />
        <StatCard label="Over credit limit" emphasis={overLimit ? "danger" : undefined} value={overLimit} hint="Customers above their limit" href="/customers" />
        <StatCard label="Net receivable (GL 1300)" value={<Money value={derived.receivables.total} decimals={0} />} hint="Balances less advances" />
      </div>
      <ControlCheck label="Receivables" code={ACCOUNTS.AR} gl={balanceOf(derived.journal, ACCOUNTS.AR)} subledger={derived.receivables.total} />
      <AgingSummary rows={rows} total={total} />
      <AgingTable rows={rows} exportFileName="receivables" action={(r) => <PaymentDialog partyType="CUSTOMER" partyId={r.id} trigger={<Button size="sm" variant="outline" className="h-7"><HandCoins /> Receive</Button>} />} />
    </>
  );
}

export function PayablesView() {
  const { state, derived } = useData();
  const rows = useMemo<AgingRow[]>(
    () =>
      state.suppliers
        .map((s) => ({ s, pos: derived.payables.bySupplier.get(s.id) }))
        .filter(({ pos }) => (pos?.balance ?? 0) > 0.5)
        .map(({ s, pos }) => ({ id: s.id, name: s.businessName, code: s.code, phone: s.phone, href: `/suppliers/${s.id}`, balance: pos!.balance, aging: pos!.aging, lastActivity: pos!.lastActivity })),
    [state.suppliers, derived.payables],
  );
  const total = sum(rows, (r) => r.balance);
  const money = cashAndBank(state, derived);
  const overdue = state.suppliers.filter((s) => {
    const pos = derived.payables.bySupplier.get(s.id);
    if (!pos) return false;
    return s.paymentTermsDays <= 30 ? pos.aging.d31_60 + pos.aging.d61_90 + pos.aging.over90 > 0 : pos.aging.d61_90 + pos.aging.over90 > 0;
  }).length;
  return (
    <>
      <PageHeader title="Payables" breadcrumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Payables" }]} description="Money the business owes suppliers, from their ledgers." />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total payable" emphasis="danger" value={<Money value={total} decimals={0} />} hint={`${rows.length} suppliers`} />
        <StatCard label="Past payment terms" emphasis={overdue ? "warning" : undefined} value={overdue} hint="Suppliers with bills older than their terms" />
        <StatCard label="Cash + bank available" value={<Money value={money.cash + money.bank} decimals={0} />} hint={total ? `Covers ${Math.min(((money.cash + money.bank) / total) * 100, 999).toFixed(0)}% of payables` : undefined} />
        <StatCard label="Net payable (GL 2100)" value={<Money value={derived.payables.total} decimals={0} />} />
      </div>
      <ControlCheck label="Payables" code={ACCOUNTS.AP} gl={balanceOf(derived.journal, ACCOUNTS.AP, undefined, false)} subledger={derived.payables.total} />
      <AgingSummary rows={rows} total={total} />
      <AgingTable rows={rows} exportFileName="payables" action={(r) => <PaymentDialog partyType="SUPPLIER" partyId={r.id} trigger={<Button size="sm" variant="outline" className="h-7"><Banknote /> Pay</Button>} />} />
    </>
  );
}

