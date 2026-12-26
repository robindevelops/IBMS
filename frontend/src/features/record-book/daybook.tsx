"use client";

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Ban, ChevronLeft, ChevronRight, Minus, Plus, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { ConfirmationDialog, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { api, errorMessage } from "@/lib/api/client";
import { rs, toAmount } from "@/lib/api/money";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import type { MoneyAccount } from "@/lib/api/types";
import { formatDate } from "@/lib/domain/format";
import { Loaded, todayPK, useIdempotencyKey } from "./common";
import { tr } from "@/lib/i18n";

type CashOutKind = "EXPENSE" | "OWNER_DRAWING" | "TRANSFER";

interface DayBook {
  date: string;
  account: { id: string; name: string; kind: MoneyAccount["kind"] };
  opening: string;
  moneyIn: string;
  moneyOut: string;
  expected: string;
  movements: Array<{ entryId: string; at: string; sourceType: string; number: string | null; description: string; reversal: boolean; in: string; out: string; balance: string }>;
  accounts: Array<{ id: string; name: string; kind: MoneyAccount["kind"]; opening: string; in: string; out: string; closing: string }>;
  sales: { bills: number; total: string };
  cashOuts: Array<{ id: string; number: string; kind: CashOutKind; amount: string; status: "POSTED" | "CANCELLED"; paidTo: string | null; notes: string | null; fromAccount: string; toAccount: string; cancelReason: string | null; createdAt: string }>;
  counts: Array<{ id: string; expected: string; counted: string; difference: string; notes: string | null; createdAt: string; by: string }>;
}

const KIND_LABELS: Record<CashOutKind, string> = { EXPENSE: "Shop expense", OWNER_DRAWING: "Owner took cash", TRANSFER: "Moved to bank / wallet" };

/** "2026-12-13 15:11:47.12+05" → "3:11 pm" */
function timeOf(pgTimestamp: string): string {
  const iso = pgTimestamp.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }).format(d).toLowerCase();
}

function shiftDay(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The shop's day book: money in and out of one account on one day, and the cash count at closing. */
export function DayBookView() {
  const today = todayPK();
  const [date, setDate] = useState(today);
  const [accountId, setAccountId] = useState<string | null>(null);
  const state = useApi<DayBook>(`/daybook?date=${date}${accountId ? `&accountId=${accountId}` : ""}`);
  const canCreate = useCan("daybook.create");

  return (
    <>
      <PageHeader
        title={tr("Daily Cash Book")}
        description={tr("Everything that came in and went out on one day, and the cash in the drawer at closing.")}
        actions={canCreate && <MoneyOutDialog date={date} />}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex w-full items-center gap-1.5 sm:w-auto">
          <Button variant="outline" size="icon" className="size-9 shrink-0" aria-label={tr("Previous day")} onClick={() => setDate(shiftDay(date, -1))}><ChevronLeft className="rtl:rotate-180" /></Button>
          <Input type="date" aria-label={tr("Day")} className="h-9 min-w-0 flex-1 sm:w-[160px] sm:flex-none" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <Button variant="outline" size="icon" className="size-9 shrink-0" aria-label={tr("Next day")} disabled={date >= today} onClick={() => setDate(shiftDay(date, 1))}><ChevronRight className="rtl:rotate-180" /></Button>
          {date !== today && <Button variant="ghost" size="sm" className="shrink-0" onClick={() => setDate(today)}>{tr("Today")}</Button>}
        </div>
        <span className="text-xs text-muted-foreground sm:ms-1 sm:text-sm">{tr(formatDate(date))}</span>
        {state.data && state.data.accounts.length > 1 && (
          <Select value={state.data.account.id} onValueChange={setAccountId}>
            <SelectTrigger aria-label={tr("Account")} className="h-9 w-full sm:ms-auto sm:w-[220px]"><SelectValue /></SelectTrigger>
            <SelectContent>{state.data.accounts.map((a) => <SelectItem key={a.id} value={a.id}>{tr(a.name)}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </div>
      <Loaded state={state}>{(d) => <DayBookBody d={d} />}</Loaded>
    </>
  );
}

function DayBookBody({ d }: { d: DayBook }) {
  const isCash = d.account.kind === "CASH";
  const word = isCash ? "cash" : "balance";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          <StatCard label={tr(`Opening ${word}`)} value={<Money value={rs(d.opening)} decimals={0} />} hint={tr(`${d.account.name}, start of the day`)} />
          <StatCard label={tr("Money in")} icon={ArrowDownLeft} value={<Money value={rs(d.moneyIn)} decimals={0} />} hint={tr(`${d.movements.filter((m) => rs(m.in) > 0).length} entries`)} />
          <StatCard label={tr("Money out")} icon={ArrowUpRight} value={<Money value={rs(d.moneyOut)} decimals={0} />} hint={tr(`${d.movements.filter((m) => rs(m.out) > 0).length} entries`)} />
          <StatCard featured label={tr(isCash ? "Cash should be" : "Closing balance")} icon={Wallet} value={<Money value={rs(d.expected)} decimals={0} />} hint={tr("Opening + in − out")} />
        </div>

        <SectionCard title={tr(`${d.account.name} on ${formatDate(d.date)}`)} description={tr("In the order they were entered. Payments come from Payments Received and bills paid at the counter; money out from this page.")}>
          <div className="-mx-1 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="hidden w-[70px] sm:table-cell">{tr("Time")}</TableHead>
                  <TableHead>{tr("Details")}</TableHead>
                  <TableHead className="text-end">{tr("In")}</TableHead>
                  <TableHead className="text-end">{tr("Out")}</TableHead>
                  <TableHead className="text-end">{tr("Balance")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableCell className="hidden sm:table-cell" />
                  <TableCell className="font-medium">{tr("Opening")} {tr(word)}</TableCell>
                  <TableCell /><TableCell />
                  <TableCell className="text-end"><Money value={rs(d.opening)} /></TableCell>
                </TableRow>
                {d.movements.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">{tr("Nothing came in or went out on this day.")}</TableCell>
                  </TableRow>
                )}
                {d.movements.map((m, i) => (
                  <TableRow key={`${m.entryId}-${i}`} className={m.reversal ? "text-muted-foreground" : undefined}>
                    <TableCell className="num hidden text-xs text-muted-foreground sm:table-cell">{tr(timeOf(m.at))}</TableCell>
                    <TableCell className="max-w-[180px] whitespace-normal sm:max-w-none">
                      <div dir="auto">{tr(m.description)}</div>
                      <div className="num text-xs text-muted-foreground">
                        <span className="sm:hidden">{tr(timeOf(m.at))}{m.number ? " · " : ""}</span>
                        {m.number && tr(m.number)}
                      </div>
                    </TableCell>
                    <TableCell className="text-end">{rs(m.in) > 0 && <Money value={rs(m.in)} className="text-emerald-700 dark:text-emerald-400" />}</TableCell>
                    <TableCell className="text-end">{rs(m.out) > 0 && <Money value={rs(m.out)} className="text-destructive" />}</TableCell>
                    <TableCell className="text-end"><Money value={rs(m.balance)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="hidden sm:table-cell" />
                  <TableCell className="font-semibold">{tr(isCash ? "Cash should be in the drawer" : "Closing balance")}</TableCell>
                  <TableCell className="text-end"><Money value={rs(d.moneyIn)} /></TableCell>
                  <TableCell className="text-end"><Money value={rs(d.moneyOut)} /></TableCell>
                  <TableCell className="text-end font-semibold"><Money value={rs(d.expected)} /></TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </SectionCard>

        <MoneyOutList d={d} />
        <AllAccounts d={d} />
      </div>

      <div className="space-y-4 xl:sticky xl:top-20">
        {isCash && <CashCountCard d={d} />}
        <SectionCard title={tr("Bills this day")}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted-foreground">{d.sales.bills} {tr(d.sales.bills === 1 ? "bill" : "bills")} {tr("written")}</span>
            <Money value={rs(d.sales.total)} className="font-semibold" />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{tr("Bill totals are not cash. Only what was paid shows above as money in; the rest is on the customers' khata.")}</p>
        </SectionCard>
      </div>
    </div>
  );
}

function CashCountCard({ d }: { d: DayBook }) {
  const canCreate = useCan("daybook.create");
  const [counted, setCounted] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const expected = rs(d.expected);
  const diff = counted === null ? null : Math.round((counted - expected) * 100) / 100;
  const latest = d.counts[0];

  const save = async () => {
    if (counted === null) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ count: { difference: string } }>("/daybook/counts", { method: "POST", body: { date: d.date, accountId: d.account.id, counted: toAmount(counted), notes: notes.trim() || undefined } });
      refreshAll();
      const dv = rs(r.count.difference);
      toast.success(tr("Cash count saved"), { description: dv === 0 ? "It matches the books." : dv < 0 ? `Short by Rs ${Math.abs(dv).toLocaleString("en-US")}` : `Rs ${dv.toLocaleString("en-US")} extra` });
      setCounted(null);
      setNotes("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard title={tr("Count the cash")} description={tr("At closing, count the drawer and enter the total. Saving keeps a record; it does not change the books.")}>
      <div className="space-y-3">
        <div className="flex justify-between text-sm"><span className="text-muted-foreground">{tr("Cash should be")}</span><Money value={expected} className="font-semibold" /></div>
        {canCreate && (
          <>
            <Field label={tr("Cash counted (Rs)")} htmlFor="count-amount">
              <NumberInput id="count-amount" value={counted ?? 0} onValueChange={(v) => setCounted(v)} />
            </Field>
            {diff !== null && <Difference value={diff} />}
            <Field label={tr("Note")} htmlFor="count-notes" hint={tr("Optional, e.g. why it's short")}>
              <Input id="count-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
            <Button className="w-full" disabled={busy || counted === null} onClick={() => void save()}>{tr("Save count")}</Button>
          </>
        )}
        {latest && (
          <div className="border-t pt-3 text-sm">
            <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{tr("Counted")}</div>
            {d.counts.map((c) => (
              <div key={c.id} className="flex items-baseline justify-between gap-2 py-1">
                <span className="text-muted-foreground">{tr(timeOf(c.createdAt))} · {tr(c.by)}{tr(c.notes ? ` · ${c.notes}` : "")}</span>
                <span className="flex items-baseline gap-2"><Money value={rs(c.counted)} /> <Difference value={rs(c.difference)} compact /></span>
              </div>
            ))}
          </div>
        )}
      </div>
    </SectionCard>
  );
}

function Difference({ value, compact = false }: { value: number; compact?: boolean }) {
  if (value === 0) return <Badge variant="outline" className="border-emerald-300 text-emerald-700">{tr(compact ? "OK" : "Matches the books")}</Badge>;
  const amount = Math.abs(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return value < 0 ? (
    <Badge variant="outline" className="border-red-300 text-red-700"><Minus className="size-3" /> {tr("Short Rs")} {tr(amount)}</Badge>
  ) : (
    <Badge variant="outline" className="border-amber-300 text-amber-700"><Plus className="size-3" /> {tr("Extra Rs")} {tr(amount)}</Badge>
  );
}

function MoneyOutList({ d }: { d: DayBook }) {
  const canCancel = useCan("daybook.cancel");
  const cancel = async (id: string, reason: string) => {
    try {
      await api(`/daybook/cash-outs/${id}/cancel`, { method: "POST", body: { reason } });
      refreshAll();
      toast.success(tr("Entry cancelled"), { description: tr("A reversing entry was added; the original stays listed.") });
    } catch (e) {
      toast.error(tr(errorMessage(e)));
    }
  };
  if (d.cashOuts.length === 0) return null;
  return (
    <SectionCard title={tr("Money out entered this day")} description={tr("From every account. A mistake is cancelled, not deleted.")}>
      <div className="divide-y">
        {d.cashOuts.map((o) => (
          <div key={o.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm ${o.status === "CANCELLED" ? "text-muted-foreground" : ""}`}>
            <div className="min-w-0 flex-1">
              <div className={o.status === "CANCELLED" ? "line-through" : "font-medium"}>
                {tr(o.kind === "EXPENSE" ? o.toAccount : o.kind === "OWNER_DRAWING" ? "Owner took cash" : `Moved to ${o.toAccount}`)}
                {o.paidTo && <span className="font-normal text-muted-foreground"> — {tr(o.paidTo)}</span>}
              </div>
              <div className="text-xs text-muted-foreground">
                <span className="num">{tr(o.number)}</span> {tr("· from")} {tr(o.fromAccount)}{tr(o.notes ? ` · ${o.notes}` : "")}
                {o.status === "CANCELLED" && ` · cancelled: ${o.cancelReason}`}
              </div>
            </div>
            <Money value={rs(o.amount)} className="font-semibold" />
            {o.status === "POSTED" && canCancel && (
              <ConfirmationDialog
                trigger={<Button variant="ghost" size="sm" className="h-7 text-muted-foreground"><Ban /> {tr("Cancel")}</Button>}
                title={tr(`Cancel ${o.number}?`)}
                description={tr("The amount goes back into the account with a reversing entry. The entry stays in the list, marked cancelled.")}
                confirmLabel={tr("Cancel entry")}
                destructive
                requireReason
                onConfirm={(reason) => void cancel(o.id, reason)}
              />
            )}
          </div>
        ))}
      </div>
    </SectionCard>
  );
}

function AllAccounts({ d }: { d: DayBook }) {
  if (d.accounts.length < 2) return null;
  return (
    <SectionCard title={tr("All accounts this day")}>
      <div className="-mx-1 overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{tr("Account")}</TableHead>
              <TableHead className="text-end">{tr("Opening")}</TableHead>
              <TableHead className="text-end">{tr("In")}</TableHead>
              <TableHead className="text-end">{tr("Out")}</TableHead>
              <TableHead className="text-end">{tr("Closing")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.accounts.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-medium">{tr(a.name)}</TableCell>
                <TableCell className="text-end"><Money value={rs(a.opening)} /></TableCell>
                <TableCell className="text-end"><Money value={rs(a.in)} hideZero /></TableCell>
                <TableCell className="text-end"><Money value={rs(a.out)} hideZero /></TableCell>
                <TableCell className="text-end font-semibold"><Money value={rs(a.closing)} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </SectionCard>
  );
}

/** Money going out: a shop expense, cash the owner takes, or cash moved to a bank or wallet. */
export function MoneyOutDialog({ date: initialDate, trigger }: { date: string; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CashOutKind>("EXPENSE");
  const [date, setDate] = useState(initialDate);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState(0);
  const [paidTo, setPaidTo] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, renewKey] = useIdempotencyKey();
  const money = useApi<{ accounts: MoneyAccount[] }>(open ? "/accounts/money" : null);
  const heads = useApi<{ accounts: Array<{ id: string; code: string; name: string }> }>(open ? "/daybook/expense-accounts" : null);

  const moneyAccounts = (money.data?.accounts ?? []).filter((a) => a.isActive);
  const from = fromId || moneyAccounts.find((a) => a.kind === "CASH")?.id || moneyAccounts[0]?.id || "";
  const targets = kind === "EXPENSE" ? (heads.data?.accounts ?? []) : moneyAccounts.filter((a) => a.id !== from);
  const to = kind === "OWNER_DRAWING" ? "" : targets.some((t) => t.id === toId) ? toId : "";
  const fromBalance = rs(moneyAccounts.find((a) => a.id === from)?.balance);

  const problem =
    amount <= 0 ? "Enter the amount" : !from ? "Choose where the money came from" : kind !== "OWNER_DRAWING" && !to ? (kind === "EXPENSE" ? "Choose what it was for" : "Choose where it went") : null;

  const reset = () => {
    setKind("EXPENSE");
    setToId("");
    setAmount(0);
    setPaidTo("");
    setNotes("");
    setError(null);
    renewKey();
  };

  const save = async () => {
    if (problem) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ cashOut: { number: string } }>("/daybook/cash-outs", {
        method: "POST",
        idempotencyKey: key,
        body: { date, kind, fromAccountId: from, toAccountId: to || undefined, amount: toAmount(amount), paidTo: paidTo.trim() || undefined, notes: notes.trim() || undefined },
      });
      refreshAll();
      toast.success(tr(`Money out ${r.cashOut.number} saved`), { description: `Rs ${amount.toLocaleString("en-US")} · ${KIND_LABELS[kind]}` });
      reset();
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setDate(initialDate);
        else reset();
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? <Button size="sm" className="h-8"><ArrowUpRight /> {tr("Money out")}</Button>}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{tr("Money out")}</DialogTitle>
          <DialogDescription>{tr("Rent, bills and other shop expenses, cash the owner takes, or cash taken to the bank.")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={tr("Type")}>
            {(Object.keys(KIND_LABELS) as CashOutKind[]).map((k) => (
              <Button key={k} type="button" role="radio" aria-checked={kind === k} variant={kind === k ? "default" : "outline"} size="sm" className="h-auto min-h-9 whitespace-normal py-1.5 text-xs" onClick={() => { setKind(k); setToId(""); }}>
                {tr(KIND_LABELS[k])}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={tr("Amount (Rs)")} htmlFor="mo-amount" required>
              <NumberInput id="mo-amount" value={amount} onValueChange={setAmount} autoFocus />
            </Field>
            <Field label={tr("Date")} htmlFor="mo-date" required>
              <Input id="mo-date" type="date" max={todayPK()} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={tr("Taken from")} htmlFor="mo-from" hint={tr(from ? `Now Rs ${fromBalance.toLocaleString("en-US")} in the books` : undefined)}>
              <Select value={from} onValueChange={setFromId}>
                <SelectTrigger id="mo-from" className="w-full"><SelectValue placeholder={tr("Loading…")} /></SelectTrigger>
                <SelectContent>{moneyAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{tr(a.name)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            {kind !== "OWNER_DRAWING" && (
              <Field label={tr(kind === "EXPENSE" ? "What for" : "Moved to")} htmlFor="mo-to" required>
                <Select value={to} onValueChange={setToId}>
                  <SelectTrigger id="mo-to" className="w-full"><SelectValue placeholder={tr(kind === "EXPENSE" ? "Rent, bill…" : targets.length ? "Choose account" : "No other account")} /></SelectTrigger>
                  <SelectContent>{targets.map((t) => <SelectItem key={t.id} value={t.id}>{tr(t.name)}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            )}
          </div>
          {kind === "TRANSFER" && targets.length === 0 && money.data && (
            <InfoNote>{tr("No bank or wallet is set up yet. Add one under Cash & Bank Accounts first.")}</InfoNote>
          )}
          <Field label={tr(kind === "OWNER_DRAWING" ? "Taken by" : "Paid to")} htmlFor="mo-paidto" hint={tr("Optional")}>
            <Input id="mo-paidto" value={paidTo} onChange={(e) => setPaidTo(e.target.value)} placeholder={tr(kind === "EXPENSE" ? "e.g. landlord, PTCL, WAPDA" : kind === "OWNER_DRAWING" ? "e.g. Shahid Mehmood" : "")} />
          </Field>
          <Field label={tr("Note")} htmlFor="mo-notes" hint={tr("Optional")}>
            <Textarea id="mo-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tr("e.g. December rent")} />
          </Field>
          {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{tr("Close")}</Button>
          <Button onClick={() => void save()} disabled={busy || !!problem} title={tr(problem ?? undefined)}>{tr("Save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
