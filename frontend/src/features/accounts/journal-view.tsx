"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, ExternalLink, Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { DetailList, FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { isWithin } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { isBalanced } from "@/lib/domain/journal";
import { sum } from "@/lib/domain/money";
import type { JournalEntry, LedgerAccount } from "@/types/domain";
import { ACCOUNT_TYPE_LABELS, type AccountLedgerRow, SOURCE_LABELS, accountLedger, entryTotal, isDebitNormal, sourceHref } from "./journal-utils";

const ALL = "__all";

/** Account picker grouped by account type. */
export function AccountPicker({ accounts, value, onChange, allowAll = true, id }: { accounts: readonly LedgerAccount[]; value: string; onChange: (v: string) => void; allowAll?: boolean; id?: string }) {
  const groups = (Object.keys(ACCOUNT_TYPE_LABELS) as LedgerAccount["type"][]).map((t) => ({ type: t, items: accounts.filter((a) => a.type === t) }));
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full sm:w-[300px]" aria-label="Ledger account">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allowAll && <SelectItem value={ALL}>All accounts (journal)</SelectItem>}
        {groups.map((g) => (
          <SelectGroup key={g.type}>
            <SelectLabel>{ACCOUNT_TYPE_LABELS[g.type]}</SelectLabel>
            {g.items.map((a) => (
              <SelectItem key={a.code} value={a.code}>
                <span className="num text-muted-foreground">{a.code}</span> {a.name}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The general journal. With "All accounts" it lists entries; choosing an
 * account turns it into that account's ledger with a running balance.
 */
export function JournalView({ initialAccount }: { initialAccount?: string }) {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const [account, setAccount] = useState(() => (state.ledgerAccounts.some((a) => a.code === initialAccount) ? initialAccount! : ALL));
  const accountByCode = useMemo(() => new Map(state.ledgerAccounts.map((a) => [a.code, a])), [state.ledgerAccounts]);
  const selected = account === ALL ? undefined : accountByCode.get(account);

  const entries = useMemo(() => derived.journal.filter((e) => isWithin(e.date, filter.range)), [derived.journal, filter.range]);
  const ledger = useMemo(() => (selected ? accountLedger(derived.journal, selected.code, isDebitNormal(selected.type), filter.range) : null), [derived.journal, selected, filter.range]);

  const entryColumns: Column<JournalEntry>[] = [
    { id: "number", header: "Entry #", cell: (e) => <span className="num font-medium">{e.number}</span>, sortValue: (e) => e.number },
    { id: "date", header: "Date", cell: (e) => formatDate(e.date), sortValue: (e) => e.date },
    { id: "source", header: "Source", cell: (e) => <StatusBadge tone="neutral" label={SOURCE_LABELS[e.sourceType] ?? e.sourceType} />, sortValue: (e) => e.sourceType, exportValue: (e) => SOURCE_LABELS[e.sourceType] ?? e.sourceType, hideBelow: "md" },
    {
      id: "doc",
      header: "Document",
      cell: (e) => {
        const href = sourceHref(e, state);
        const label = e.sourceNumber === "OPENING" ? "Opening" : e.sourceNumber;
        return href ? <Link href={href} onClick={(ev) => ev.stopPropagation()} className="num text-primary hover:underline">{label}</Link> : <span className="num">{label}</span>;
      },
      exportValue: (e) => e.sourceNumber,
    },
    { id: "memo", header: "Memo", cell: (e) => <span className="line-clamp-1">{e.memo}{e.id.endsWith("-rev") && <StatusBadge tone="danger" label="Reversal" className="ms-2" />}</span>, exportValue: (e) => e.memo, hideBelow: "lg" },
    { id: "lines", header: "Lines", cell: (e) => e.lines.length, align: "right", hideBelow: "lg" },
    { id: "amount", header: "Amount", cell: (e) => <Money value={entryTotal(e)} className="font-medium" />, sortValue: entryTotal, align: "right" },
  ];
  const entryFilters: FilterDef<JournalEntry>[] = [
    { id: "source", label: "Source", options: Object.entries(SOURCE_LABELS).map(([value, label]) => ({ value, label })), predicate: (e, v) => e.sourceType === v },
    { id: "rev", label: "Reversals", options: [{ value: "only", label: "Reversals only" }, { value: "hide", label: "Hide reversals" }], predicate: (e, v) => (v === "only" ? e.id.endsWith("-rev") : !e.id.endsWith("-rev")) },
  ];

  const ledgerColumns: Column<AccountLedgerRow>[] = [
    { id: "date", header: "Date", cell: (r) => formatDate(r.entry.date), sortValue: (r) => `${r.entry.date}${r.entry.number}` },
    { id: "number", header: "Entry #", cell: (r) => <span className="num text-xs">{r.entry.number}</span>, exportValue: (r) => r.entry.number, hideBelow: "md" },
    { id: "memo", header: "Details", cell: (r) => <div className="min-w-0"><div className="truncate">{r.entry.memo}</div><div className="text-xs text-muted-foreground">{SOURCE_LABELS[r.entry.sourceType]} <span className="num">{r.entry.sourceNumber !== "OPENING" ? r.entry.sourceNumber : ""}</span></div></div>, exportValue: (r) => r.entry.memo },
    { id: "debit", header: "Debit", cell: (r) => <Money value={r.debit} hideZero />, sortValue: (r) => r.debit, align: "right" },
    { id: "credit", header: "Credit", cell: (r) => <Money value={r.credit} hideZero />, sortValue: (r) => r.credit, align: "right" },
    { id: "balance", header: "Balance", cell: (r) => <Money value={r.balance} colorize className="font-medium" />, align: "right" },
  ];

  return (
    <>
      <PageHeader
        title={selected ? `Ledger — ${selected.name}` : "Journal Entries"}
        breadcrumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Journal Entries" }]}
        description="Double-entry records created automatically when documents are posted. They cannot be edited; corrections are made by cancelling or returning the source document, which posts a reversing entry."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <FutureFeatureButton feature="Manual journal vouchers (with approval)" size="default"><Plus /> Manual entry</FutureFeatureButton>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <AccountPicker accounts={state.ledgerAccounts} value={account} onChange={setAccount} id="journal-account" />
        {selected && <span className="text-xs text-muted-foreground">{ACCOUNT_TYPE_LABELS[selected.type]} · {selected.group} · normal balance {isDebitNormal(selected.type) ? "debit" : "credit"}</span>}
      </div>

      {selected && ledger ? (
        <>
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Opening balance" value={<Money value={ledger.opening} decimals={0} colorize />} hint={formatDate(filter.range.from)} />
            <StatCard label="Debits" value={<Money value={ledger.totalDebit} decimals={0} />} />
            <StatCard label="Credits" value={<Money value={ledger.totalCredit} decimals={0} />} />
            <StatCard label="Closing balance" emphasis="primary" value={<Money value={ledger.closing} decimals={0} colorize />} hint={formatDate(filter.range.to)} />
          </div>
          <DataTable
            key={selected.code}
            data={ledger.rows}
            columns={ledgerColumns}
            getRowId={(r) => r.entry.id}
            rowHref={(r) => `/accounts/journal/${r.entry.id}`}
            searchText={(r) => `${r.entry.memo} ${r.entry.sourceNumber} ${r.entry.number}`}
            defaultSort={{ id: "date" }}
            pageSize={25}
            exportFileName={`ledger-${selected.code}`}
            emptyTitle="No postings to this account in the period"
            footer={(rows) => ({ date: <span className="text-xs">{rows.length} shown</span>, debit: <Money value={sum(rows, (r) => r.debit)} className="font-semibold" />, credit: <Money value={sum(rows, (r) => r.credit)} className="font-semibold" /> })}
          />
        </>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard label="Entries in period" value={entries.length} />
            <StatCard label="Total debits" value={<Money value={sum(entries, entryTotal)} decimals={0} />} hint="Equal to total credits" />
            <StatCard label="Reversals" value={entries.filter((e) => e.id.endsWith("-rev")).length} hint="From cancelled documents" />
          </div>
          <DataTable
            data={entries}
            columns={entryColumns}
            getRowId={(e) => e.id}
            rowHref={(e) => `/accounts/journal/${e.id}`}
            searchText={(e) => `${e.number} ${e.sourceNumber} ${e.memo}`}
            searchPlaceholder="Search entry #, document # or memo…"
            filters={entryFilters}
            defaultSort={{ id: "number", desc: true }}
            pageSize={25}
            exportFileName="journal"
            emptyTitle="No journal entries in this period"
          />
        </>
      )}
    </>
  );
}

export function JournalEntryView({ id }: { id: string }) {
  const { state, derived } = useData();
  const entry = derived.journal.find((e) => e.id === id);
  if (!entry) return <RecordNotFound entity="Journal entry" backHref="/accounts/journal" backLabel="Back to journal" />;
  const accountByCode = new Map(state.ledgerAccounts.map((a) => [a.code, a]));
  const href = sourceHref(entry, state);
  const balanced = isBalanced(entry);
  const totalDr = sum(entry.lines, (l) => l.debit);
  const totalCr = sum(entry.lines, (l) => l.credit);
  const partyName = (pid?: string) => (pid ? (derived.customerById.get(pid)?.businessName ?? derived.supplierById.get(pid)?.businessName) : undefined);
  const reversal = entry.id.endsWith("-rev") ? derived.journal.find((e) => e.id === entry.id.slice(0, -4)) : derived.journal.find((e) => e.id === `${entry.id}-rev`);

  return (
    <>
      <PageHeader
        title={<span className="num">{entry.number}</span>}
        breadcrumbs={[{ label: "Accounts", href: "/accounts" }, { label: "Journal Entries", href: "/accounts/journal" }, { label: entry.number }]}
        meta={
          <>
            <StatusBadge tone="neutral" label={SOURCE_LABELS[entry.sourceType] ?? entry.sourceType} />
            {balanced ? <StatusBadge tone="success" label="Balanced" /> : <StatusBadge tone="danger" label="Unbalanced" />}
            {entry.id.endsWith("-rev") && <StatusBadge tone="danger" label="Reversal" />}
          </>
        }
        actions={
          <>
            {href && (
              <Button variant="outline" asChild>
                <Link href={href}><ExternalLink /> Open source document</Link>
              </Button>
            )}
            <Button variant="outline" onClick={() => window.print()}><Printer /> Print</Button>
          </>
        }
      />
      <div className="print-area grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Lines" className="lg:col-span-2" contentClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <th className="px-4 py-2 text-start font-medium">Account</th>
                  <th className="px-3 py-2 text-start font-medium">Party</th>
                  <th className="px-3 py-2 text-end font-medium">Debit</th>
                  <th className="px-4 py-2 text-end font-medium">Credit</th>
                </tr>
              </thead>
              <tbody>
                {entry.lines.map((l, i) => {
                  const acc = accountByCode.get(l.accountCode);
                  return (
                    <tr key={i} className="border-b last:border-0">
                      <td className={l.credit > 0 ? "px-4 py-2 ps-10" : "px-4 py-2"}>
                        <Link href={`/accounts/journal?account=${l.accountCode}`} className="hover:text-primary hover:underline">
                          <span className="num me-2 text-muted-foreground">{l.accountCode}</span>
                          {acc?.name ?? "Unknown account"}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{partyName(l.partyId) ?? "—"}</td>
                      <td className="px-3 py-2 text-end"><Money value={l.debit} hideZero /></td>
                      <td className="px-4 py-2 text-end"><Money value={l.credit} hideZero /></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/30 font-semibold">
                  <td className="px-4 py-2" colSpan={2}>Total</td>
                  <td className="px-3 py-2 text-end"><Money value={totalDr} /></td>
                  <td className="px-4 py-2 text-end"><Money value={totalCr} /></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Details">
            <DetailList
              columns={1}
              items={[
                { label: "Date", value: formatDate(entry.date) },
                { label: "Memo", value: entry.memo },
                { label: "Source document", value: href ? <Link href={href} className="num text-primary hover:underline">{entry.sourceNumber}</Link> : entry.sourceNumber },
                { label: "Created by", value: "System (automatic posting)" },
                ...(reversal ? [{ label: entry.id.endsWith("-rev") ? "Reverses" : "Reversed by", value: <Link href={`/accounts/journal/${reversal.id}`} className="num text-primary hover:underline">{reversal.number}</Link> }] : []),
              ]}
            />
          </SectionCard>
          <div className="flex items-start gap-2 rounded-md border px-3 py-2 text-xs text-muted-foreground">
            {balanced ? <CheckCircle2 className="mt-0.5 size-3.5 text-success" /> : <CircleAlert className="mt-0.5 size-3.5 text-destructive" />}
            <span>Debits {balanced ? "equal" : "do not equal"} credits. Entries are derived from documents in this demo and are recalculated on every change.</span>
          </div>
          <InfoNote>Entry numbers are assigned in date order across the demo data, so they can shift when an earlier-dated document is added in this session. The backend will assign permanent numbers.</InfoNote>
        </div>
      </div>
    </>
  );
}
