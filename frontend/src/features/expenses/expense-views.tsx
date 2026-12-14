"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, Paperclip, Plus, Receipt, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { RankingChart, TrendChart } from "@/components/charts/charts";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { Field } from "@/components/shared/form-field";
import { DetailList, FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, percentChange } from "@/components/shared/stat-card";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY, addMonths, daysBetween, isWithin, monthKey, monthLabel, previousPeriod, resolvePreset, startOfMonth } from "@/lib/domain/dates";
import { PAYMENT_METHOD_LABELS, formatDate } from "@/lib/domain/format";
import { round2, sum } from "@/lib/domain/money";
import type { Expense, ExpenseCategory } from "@/types/domain";

/* ------------------------------------------------------------------ */
/* Overview                                                           */
/* ------------------------------------------------------------------ */

export function ExpensesOverviewView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const range = filter.range;
  const inRange = useMemo(() => state.expenses.filter((x) => isWithin(x.date, range)), [state.expenses, range]);
  const prev = useMemo(() => {
    const p = previousPeriod(range);
    return state.expenses.filter((x) => isWithin(x.date, p));
  }, [state.expenses, range]);
  const total = sum(inRange, (x) => x.amount);
  const prevTotal = sum(prev, (x) => x.amount);
  const days = daysBetween(range.from, range.to) + 1;

  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of inRange) m.set(x.categoryId, (m.get(x.categoryId) ?? 0) + x.amount);
    return [...m].map(([id, value]) => ({ name: derived.expenseCategoryById.get(id)?.name ?? "Other", value: round2(value) })).sort((a, b) => b.value - a.value);
  }, [inRange, derived.expenseCategoryById]);

  const monthly = useMemo(() => {
    const from = startOfMonth(addMonths(DEMO_TODAY, -5));
    const keys = Array.from({ length: 6 }, (_, i) => monthKey(addMonths(DEMO_TODAY, i - 5)));
    const fixed = new Set(["exc-rent", "exc-salaries", "exc-electricity"]);
    const m = new Map(keys.map((k) => [k, { fixed: 0, variable: 0 }]));
    for (const x of state.expenses) {
      if (x.date < from) continue;
      const row = m.get(monthKey(x.date));
      if (!row) continue;
      if (fixed.has(x.categoryId)) row.fixed += x.amount;
      else row.variable += x.amount;
    }
    return keys.map((k) => ({ month: monthLabel(k), fixed: round2(m.get(k)!.fixed), variable: round2(m.get(k)!.variable) }));
  }, [state.expenses]);

  const byMachine = state.machines.map((mc) => ({ machine: mc, amount: sum(inRange.filter((x) => x.machineId === mc.id), (x) => x.amount) }));
  const noReceipt = inRange.filter((x) => !x.hasReceipt);
  const recent = [...state.expenses].sort((a, b) => (b.date + b.number).localeCompare(a.date + a.number)).slice(0, 8);

  return (
    <>
      <PageHeader
        title="Expenses"
        description="Running costs of the shop, godown and press machines."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button asChild>
              <Link href="/expenses/new"><Plus /> Add expense</Link>
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total expenses" emphasis="danger" value={<Money value={total} decimals={0} />} delta={percentChange(total, prevTotal)} deltaGoodWhenUp={false} hint={`${inRange.length} entries · vs previous period`} href="/expenses/all" />
        <StatCard label="Average per day" value={<Money value={days ? total / days : 0} decimals={0} />} hint={`${days} days`} />
        <StatCard label="Largest category" value={byCategory[0]?.name ?? "—"} hint={byCategory[0] ? <Money value={byCategory[0].value} decimals={0} /> : undefined} />
        <StatCard label="Without receipt" emphasis={noReceipt.length ? "warning" : undefined} value={noReceipt.length} hint={<>Worth <Money value={sum(noReceipt, (x) => x.amount)} decimals={0} /> — collect bills</>} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="By category" description={`${formatDate(range.from)} – ${formatDate(range.to)}`}>
          {byCategory.length ? <RankingChart data={byCategory} height={Math.max(160, byCategory.length * 30)} color="var(--chart-5)" /> : <p className="py-10 text-center text-sm text-muted-foreground">No expenses in this period.</p>}
        </SectionCard>
        <SectionCard title="Monthly trend" description="Fixed (rent, salaries, electricity) vs other costs, last 6 months">
          <TrendChart data={monthly} xKey="month" stacked series={[{ key: "fixed", label: "Fixed", color: "var(--chart-1)" }, { key: "variable", label: "Other", color: "var(--chart-4)" }]} />
        </SectionCard>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Machine-related costs" description="In the selected period" contentClassName="p-0">
          <ul className="divide-y">
            {byMachine.map(({ machine, amount }) => (
              <li key={machine.id}>
                <Link href={`/machines/${machine.id}`} className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-muted/50">
                  <span>{machine.name}</span>
                  <Money value={amount} decimals={0} hideZero className="font-medium" />
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard title="Latest expenses" className="lg:col-span-2" contentClassName="p-0" action={<Link href="/expenses/all" className="text-xs text-primary hover:underline">View all</Link>}>
          <ul className="divide-y">
            {recent.map((x) => (
              <li key={x.id}>
                <Link href={`/expenses/all/${x.id}`} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-2 text-sm hover:bg-muted/50">
                  <span className="min-w-0">
                    <span className="block truncate">{x.description}{x.createdInSession && <DemoBadge className="ms-2" />}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(x.date)} · {derived.expenseCategoryById.get(x.categoryId)?.name} · {derived.accountById.get(x.accountId)?.name}</span>
                  </span>
                  <Money value={x.amount} decimals={0} className="font-medium" />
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
/* All expenses                                                       */
/* ------------------------------------------------------------------ */

export function AllExpensesView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const rows = useMemo(() => state.expenses.filter((x) => isWithin(x.date, filter.range)), [state.expenses, filter.range]);

  const columns: Column<Expense>[] = [
    { id: "number", header: "Expense #", cell: (x) => <span className="num font-medium">{x.number}{x.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (x) => x.number },
    { id: "date", header: "Date", cell: (x) => formatDate(x.date), sortValue: (x) => x.date },
    { id: "category", header: "Category", cell: (x) => derived.expenseCategoryById.get(x.categoryId)?.name ?? "—", sortValue: (x) => derived.expenseCategoryById.get(x.categoryId)?.name ?? "" },
    { id: "description", header: "Description", cell: (x) => <span className="line-clamp-1">{x.description}</span>, exportValue: (x) => x.description, hideBelow: "md" },
    { id: "machine", header: "Machine", cell: (x) => (x.machineId ? derived.machineById.get(x.machineId)?.name : <span className="text-muted-foreground">—</span>), exportValue: (x) => (x.machineId ? (derived.machineById.get(x.machineId)?.name ?? "") : ""), hideBelow: "lg" },
    { id: "account", header: "Paid from", cell: (x) => <span className="text-xs">{derived.accountById.get(x.accountId)?.name}</span>, exportValue: (x) => derived.accountById.get(x.accountId)?.name ?? "", hideBelow: "lg" },
    { id: "receipt", header: "Receipt", cell: (x) => (x.hasReceipt ? <StatusBadge tone="success" label="On file" /> : <StatusBadge tone="warning" label="Missing" />), exportValue: (x) => (x.hasReceipt ? "Yes" : "No"), sortValue: (x) => (x.hasReceipt ? 1 : 0), hideBelow: "md" },
    { id: "amount", header: "Amount", cell: (x) => <Money value={x.amount} className="font-medium" />, sortValue: (x) => x.amount, align: "right" },
  ];
  const filters: FilterDef<Expense>[] = [
    { id: "category", label: "Category", options: state.expenseCategories.map((c) => ({ value: c.id, label: c.name })), predicate: (x, v) => x.categoryId === v },
    { id: "account", label: "Paid from", options: state.moneyAccounts.map((a) => ({ value: a.id, label: a.name })), predicate: (x, v) => x.accountId === v },
    { id: "machine", label: "Machine", options: [{ value: "none", label: "Not machine-related" }, ...state.machines.map((m) => ({ value: m.id, label: m.name }))], predicate: (x, v) => (v === "none" ? !x.machineId : x.machineId === v) },
    { id: "receipt", label: "Receipt", options: [{ value: "yes", label: "On file" }, { value: "no", label: "Missing" }], predicate: (x, v) => x.hasReceipt === (v === "yes") },
  ];

  return (
    <>
      <PageHeader
        title="All Expenses"
        breadcrumbs={[{ label: "Expenses", href: "/expenses" }, { label: "All Expenses" }]}
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button asChild>
              <Link href="/expenses/new"><Plus /> Add expense</Link>
            </Button>
          </>
        }
      />
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(x) => x.id}
        rowHref={(x) => `/expenses/all/${x.id}`}
        searchText={(x) => `${x.number} ${x.description} ${derived.expenseCategoryById.get(x.categoryId)?.name ?? ""}`}
        searchPlaceholder="Search expense #, description or category…"
        filters={filters}
        defaultSort={{ id: "date", desc: true }}
        pageSize={20}
        exportFileName="expenses"
        emptyTitle="No expenses in this period"
        emptyAction={<Button asChild size="sm"><Link href="/expenses/new"><Plus /> Add expense</Link></Button>}
        footer={(visible) => ({ number: <span className="text-xs">{visible.length} shown</span>, amount: <Money value={sum(visible, (x) => x.amount)} className="font-semibold" /> })}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Detail                                                             */
/* ------------------------------------------------------------------ */

export function ExpenseDetailView({ id }: { id: string }) {
  const { state, derived } = useData();
  const x = state.expenses.find((e) => e.id === id);
  if (!x) return <RecordNotFound entity="Expense" backHref="/expenses/all" backLabel="Back to expenses" />;
  const category = derived.expenseCategoryById.get(x.categoryId);
  const account = derived.accountById.get(x.accountId);
  const je = derived.journal.find((e) => e.id === `je-${x.id}`);
  const by = derived.employeeById.get(x.recordedBy);
  const machine = x.machineId ? derived.machineById.get(x.machineId) : undefined;

  return (
    <>
      <PageHeader
        title={<span className="num">{x.number}</span>}
        breadcrumbs={[{ label: "Expenses", href: "/expenses" }, { label: "All Expenses", href: "/expenses/all" }, { label: x.number }]}
        meta={
          <>
            {x.createdInSession ? <DemoBadge /> : <StatusBadge tone="neutral" label="Sample data" />}
            {x.hasReceipt ? <StatusBadge tone="success" label="Receipt on file" /> : <StatusBadge tone="warning" label="Receipt missing" />}
          </>
        }
        actions={
          <>
            <FutureFeatureButton feature="Attaching receipt photos" size="default"><Paperclip /> Attach receipt</FutureFeatureButton>
            <FutureFeatureButton feature="Reversing an expense (with approval)" size="default"><Undo2 /> Request reversal</FutureFeatureButton>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Expense" className="lg:col-span-2">
          <div className="mb-4 flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted"><Receipt className="size-5 text-muted-foreground" /></div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-medium">{x.description}</div>
              <div className="text-sm text-muted-foreground">{category?.name}</div>
            </div>
            <Money value={x.amount} className="text-2xl font-semibold" />
          </div>
          <DetailList
            items={[
              { label: "Date", value: formatDate(x.date) },
              { label: "Category", value: category ? `${category.name} (GL ${category.accountCode})` : "—" },
              { label: "Paid by", value: PAYMENT_METHOD_LABELS[x.method] },
              { label: "Paid from", value: account ? <Link href={account.kind === "CASH" ? `/accounts/cash?account=${account.id}` : `/accounts/bank?account=${account.id}`} className="text-primary hover:underline">{account.name}</Link> : "—" },
              { label: "Machine", value: machine ? <Link href={`/machines/${machine.id}`} className="text-primary hover:underline">{machine.name}</Link> : "Not machine-related" },
              { label: "Recorded by", value: by ? <Link href={`/employees/${by.id}`} className="hover:underline">{by.name}</Link> : x.recordedBy },
            ]}
          />
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Accounting entry" action={je && <Link href={`/accounts/journal/${je.id}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">{je.number} <ExternalLink className="size-3" /></Link>}>
            {je ? (
              <table className="w-full text-sm">
                <tbody>
                  {je.lines.map((l, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="py-1.5"><span className="num me-1 text-xs text-muted-foreground">{l.accountCode}</span>{state.ledgerAccounts.find((a) => a.code === l.accountCode)?.name}</td>
                      <td className="py-1.5 text-end text-xs">{l.debit ? "Dr" : "Cr"}</td>
                      <td className="py-1.5 text-end"><Money value={l.debit || l.credit} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted-foreground">No entry found.</p>
            )}
          </SectionCard>
          <InfoNote>Expenses are never deleted. A mistake is corrected with a reversing entry, so the audit trail stays complete.</InfoNote>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Categories                                                         */
/* ------------------------------------------------------------------ */

function AddCategoryDialog() {
  const { state, actions } = useData();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [accountCode, setAccountCode] = useState("6190");
  const [description, setDescription] = useState("");
  const [attempted, setAttempted] = useState(false);
  const expenseAccounts = state.ledgerAccounts.filter((a) => a.type === "EXPENSE" && a.code.startsWith("6"));
  const trimmed = name.trim();
  const duplicate = state.expenseCategories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase());
  const nameError = trimmed.length < 2 ? "Enter a name" : duplicate ? "A category with this name already exists" : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setName("");
          setAccountCode("6190");
          setDescription("");
          setAttempted(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button><Plus /> Add category</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New expense category</DialogTitle>
          <DialogDescription>Each category posts to an expense account in the chart of accounts.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Name" htmlFor="exc-name" required error={attempted ? nameError : undefined}>
            <Input id="exc-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Generator Diesel" maxLength={50} />
          </Field>
          <Field label="Ledger account" htmlFor="exc-acc">
            <Select value={accountCode} onValueChange={setAccountCode}>
              <SelectTrigger id="exc-acc" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {expenseAccounts.map((a) => (
                  <SelectItem key={a.code} value={a.code}><span className="num text-muted-foreground">{a.code}</span> {a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Description" htmlFor="exc-desc">
            <Textarea id="exc-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={160} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            onClick={() => {
              setAttempted(true);
              if (nameError) return;
              actions.addExpenseCategory({ name: trimmed, accountCode, description: description.trim() });
              toast.success("Category added (demo)", { description: "Saved in this browser session only." });
              setOpen(false);
            }}
          >
            Add category
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ExpenseCategoriesView() {
  const { state } = useData();
  const year = resolvePreset("fiscal_year");
  const stats = useMemo(() => {
    const m = new Map<string, { count: number; total: number; last: string | null }>();
    for (const x of state.expenses) {
      const s = m.get(x.categoryId) ?? { count: 0, total: 0, last: null };
      if (isWithin(x.date, year)) {
        s.count += 1;
        s.total += x.amount;
      }
      if (!s.last || x.date > s.last) s.last = x.date;
      m.set(x.categoryId, s);
    }
    return m;
  }, [state.expenses, year]);
  const accountName = (code: string) => state.ledgerAccounts.find((a) => a.code === code)?.name ?? code;
  const grand = sum([...stats.values()], (s) => s.total);

  const columns: Column<ExpenseCategory>[] = [
    { id: "name", header: "Category", cell: (c) => <div><div className="font-medium">{c.name}</div><div className="text-xs text-muted-foreground">{c.description}</div></div>, sortValue: (c) => c.name },
    { id: "account", header: "Ledger account", cell: (c) => <Link href={`/accounts/journal?account=${c.accountCode}`} className="text-xs hover:text-primary hover:underline"><span className="num">{c.accountCode}</span> · {accountName(c.accountCode)}</Link>, exportValue: (c) => `${c.accountCode} ${accountName(c.accountCode)}`, hideBelow: "md" },
    { id: "count", header: "Entries (FY)", cell: (c) => stats.get(c.id)?.count ?? 0, sortValue: (c) => stats.get(c.id)?.count ?? 0, align: "right", hideBelow: "sm" },
    { id: "last", header: "Last used", cell: (c) => <span className="text-xs">{formatDate(stats.get(c.id)?.last)}</span>, sortValue: (c) => stats.get(c.id)?.last ?? "", hideBelow: "lg" },
    { id: "share", header: "Share", cell: (c) => <span className="num text-xs">{grand ? (((stats.get(c.id)?.total ?? 0) / grand) * 100).toFixed(1) : "0.0"}%</span>, sortValue: (c) => stats.get(c.id)?.total ?? 0, align: "right", hideBelow: "md" },
    { id: "total", header: "Total (FY)", cell: (c) => <Money value={stats.get(c.id)?.total ?? 0} decimals={0} hideZero className="font-medium" />, sortValue: (c) => stats.get(c.id)?.total ?? 0, align: "right" },
  ];
  return (
    <>
      <PageHeader title="Expense Categories" breadcrumbs={[{ label: "Expenses", href: "/expenses" }, { label: "Categories" }]} description={`Totals are for the current fiscal year (${formatDate(year.from)} – ${formatDate(year.to)}).`} actions={<AddCategoryDialog />} />
      <DataTable
        data={state.expenseCategories}
        columns={columns}
        getRowId={(c) => c.id}
        searchText={(c) => `${c.name} ${c.description} ${c.accountCode}`}
        defaultSort={{ id: "total", desc: true }}
        exportFileName="expense-categories"
        footer={(rows) => ({ name: <span className="text-xs">{rows.length} categories</span>, total: <Money value={sum(rows, (c) => stats.get(c.id)?.total ?? 0)} decimals={0} className="font-semibold" /> })}
      />
      <InfoNote className="mt-3">Categories in use can&apos;t be deleted because past expenses refer to them. Renaming and archiving will be added with the backend.</InfoNote>
    </>
  );
}
