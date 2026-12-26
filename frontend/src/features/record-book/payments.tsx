"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Check, ChevronsUpDown, HandCoins, Plus, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { Field } from "@/components/shared/form-field";
import { ConfirmationDialog, DetailList, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import { fromPaisa, rs, sumRs, toAmount, toPaisa } from "@/lib/api/money";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import { METHOD_ACCOUNT_KINDS, METHOD_LABELS, PAYMENT_METHODS, type BillListItem, type CustomerListItem, type MoneyAccount, type Payment, type PaymentListItem, type PaymentMethod } from "@/lib/api/types";
import { formatDate } from "@/lib/domain/format";
import { cn } from "@/lib/utils";
import { Loaded, NotFound, isRecordId, todayPK, useIdempotencyKey } from "./common";
import { AttachmentsCard } from "./attachments";
import { tr } from "@/lib/i18n";

/* ------------------------------------------------------------------ list */

export function paymentColumns({ withCustomer }: { withCustomer: boolean }): Column<PaymentListItem>[] {
  const cols: Column<PaymentListItem>[] = [
    { id: "number", header: "Receipt", cell: (p) => <div><span className="num font-medium text-primary">{tr(p.number)}</span><div className="text-xs text-muted-foreground md:hidden">{tr(formatDate(p.date))}</div></div>, sortValue: (p) => p.number },
    { id: "date", header: "Date", cell: (p) => <span className="num">{tr(formatDate(p.date))}</span>, sortValue: (p) => p.date, hideBelow: "md" },
  ];
  if (withCustomer) cols.push({ id: "customer", header: "Customer", cell: (p) => <Link href={`/customers/${p.customerId}`} className="font-medium hover:text-primary hover:underline">{tr(p.customerName)}</Link>, sortValue: (p) => p.customerName });
  cols.push(
    { id: "method", header: "Method", cell: (p) => <span className="text-xs">{tr((p.methods ?? []).map((m) => METHOD_LABELS[m]).join(" + "))}</span>, sortValue: (p) => (p.methods ?? []).join(), hideBelow: "xl" },
    {
      id: "against",
      header: "Against bills",
      cell: (p) => (
        <div className="text-xs">
          {p.bills.length === 0 && <span className="text-muted-foreground">{tr("Not applied to a bill")}</span>}
          {p.bills.slice(0, 3).map((b) => (
            <div key={b.id}><Link href={`/bills/${b.id}`} className="num text-primary hover:underline">{tr(b.number)}</Link> <Money value={rs(b.amount)} decimals={0} className="text-muted-foreground" /></div>
          ))}
          {p.bills.length > 3 && <div className="text-muted-foreground">+{p.bills.length - 3} {tr("more")}</div>}
          {p.status === "POSTED" && rs(p.unallocated) > 0 && p.bills.length > 0 && <div className="text-muted-foreground">+<Money value={rs(p.unallocated)} decimals={0} /> {tr("not applied to a bill")}</div>}
        </div>
      ),
      hideBelow: "xl",
    },
    { id: "amount", header: "Amount", cell: (p) => <Money value={rs(p.total)} className={p.status === "REVERSED" ? "text-muted-foreground line-through" : "font-medium text-success"} />, sortValue: (p) => rs(p.total), align: "right" },
    { id: "status", header: "Status", cell: (p) => <StatusBadge tone={p.status === "POSTED" ? "success" : "neutral"} label={tr(p.status === "POSTED" ? "Received" : "Reversed")} />, sortValue: (p) => p.status },
  );
  return cols;
}

export function PaymentsListView() {
  const [filter, setFilter] = useDateFilter("this_month", todayPK());
  const state = useApi<{ payments: PaymentListItem[]; total: number }>(`/payments?from=${filter.range.from}&to=${filter.range.to}&limit=1000`);
  const canPay = useCan("payments.create");
  const filters: FilterDef<PaymentListItem>[] = [
    { id: "method", label: "Method", options: PAYMENT_METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m] })), predicate: (p, v) => (p.methods ?? []).includes(v as PaymentMethod) },
    { id: "status", label: "Status", options: [{ value: "POSTED", label: "Received" }, { value: "REVERSED", label: "Reversed" }], predicate: (p, v) => p.status === v },
  ];
  return (
    <>
      <PageHeader
        title={tr("Payments Received")}
        breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: "Payments received" }]}
        description={tr("Every payment a customer has made, and which bills it paid.")}
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} today={todayPK()} />
            {canPay && <RecordPaymentDialog trigger={<Button size="sm" className="h-8"><HandCoins /> {tr("Record payment")}</Button>} />}
          </>
        }
      />
      <Loaded state={state}>
        {({ payments, total }) => {
          const live = payments.filter((p) => p.status === "POSTED");
          return (
            <>
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <StatCard label={tr("Received in this period")} emphasis="success" value={<Money value={sumRs(live, (p) => p.total)} decimals={0} />} hint={tr(`${live.length} payments`)} featured />
                <StatCard label={tr("In cash")} value={<Money value={sumRs(live.filter((p) => p.methods?.length === 1 && p.methods[0] === "CASH"), (p) => p.total)} decimals={0} />} hint={tr("Cash-only payments")} />
                <StatCard label={tr("Not applied to a bill")} value={<Money value={sumRs(live, (p) => p.unallocated)} decimals={0} />} hint={tr("Counts on the khata; can be applied to later bills")} />
              </div>
              {total > payments.length && <InfoNote className="mb-3">{tr("Showing")} {payments.length} {tr("of")} {total} {tr("payments. Narrow the date range to see the rest.")}</InfoNote>}
              <DataTable
                data={payments}
                columns={paymentColumns({ withCustomer: true })}
                getRowId={(p) => p.id}
                searchText={(p) => `${p.number} ${p.customerName} ${p.reference ?? ""} ${p.bills.map((b) => b.number).join(" ")}`}
                searchPlaceholder={tr("Receipt, customer or bill number…")}
                filters={filters}
                defaultSort={{ id: "date", desc: true }}
                rowHref={(p) => `/sales/payments/${p.id}`}
                exportFileName="payments-received"
                emptyTitle={tr("No payments in this period")}
                footer={(r) => ({ number: <span className="text-xs">{r.length} {tr("payments")}</span>, amount: <Money value={sumRs(r.filter((p) => p.status === "POSTED"), (p) => p.total)} className="font-semibold" /> })}
              />
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/* ------------------------------------------------------------------ detail */

export function PaymentDetailView({ id }: { id: string }) {
  const valid = isRecordId(id);
  const state = useApi<{ payment: Payment }>(valid ? `/payments/${id}` : null);
  const canReverse = useCan("payments.reverse");
  const canPay = useCan("payments.create");
  if (!valid) return <NotFound entity={tr("Payment")} backHref="/sales/payments" />;
  return (
    <Loaded state={state} entity={tr("Payment")} backHref="/sales/payments">
      {({ payment: p }) => {
        const reverse = async (reason: string) => {
          try {
            await api(`/payments/${p.id}/reverse`, { method: "POST", body: { reason } });
            refreshAll();
            toast.success(tr(`Payment ${p.number} reversed`), { description: tr("It no longer counts on the bills or the khata. The record stays for history.") });
          } catch (e) {
            toast.error(tr("Payment not reversed"), { description: tr(errorMessage(e)) });
          }
        };
        return (
          <>
            <PageHeader
              title={tr(`Payment ${p.number}`)}
              breadcrumbs={[{ label: "Payments received", href: "/sales/payments" }, { label: p.number }]}
              description={<>{tr("From")} <Link className="font-medium text-foreground hover:underline" href={`/customers/${p.customerId}`}>{tr(p.customerName)}</Link> {tr("on")} {tr(formatDate(p.date))}</>}
              meta={<StatusBadge tone={p.status === "POSTED" ? "success" : "neutral"} label={tr(p.status === "POSTED" ? "Received" : "Reversed")} />}
              actions={
                p.status === "POSTED" && (
                  <>
                    {canPay && rs(p.unallocated) > 0 && <AllocateAdvanceDialog payment={p} />}
                    {canReverse && (
                      <ConfirmationDialog
                        trigger={<Button variant="outline" size="sm" className="h-8 text-destructive"><Undo2 /> {tr("Reverse payment")}</Button>}
                        title={tr(`Reverse payment ${p.number}?`)}
                        description={<>{tr("Use this only if the payment was entered by mistake. The")} <Money value={rs(p.total)} /> {tr("stops counting on")} {tr(p.allocations.length ? "its bills and " : "")}{tr("the customer's khata. The record is kept, marked as reversed, with your reason.")}</>}
                        confirmLabel={tr("Reverse payment")}
                        destructive
                        requireReason
                        onConfirm={(reason) => void reverse(reason)}
                      />
                    )}
                  </>
                )
              }
            />
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <SectionCard title={tr("Applied to bills")}>
                {p.allocations.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{tr("Not applied to any bill. The full amount still counts on the customer's khata.")}</p>
                ) : (
                  <Table>
                    <TableHeader><TableRow><TableHead>{tr("Bill")}</TableHead><TableHead>{tr("Bill date")}</TableHead><TableHead className="text-end">{tr("Amount")}</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {p.allocations.map((a) => (
                        <TableRow key={`${a.billId}-${a.allocatedAt}`}>
                          <TableCell><Link className="num text-primary hover:underline" href={`/bills/${a.billId}`}>{tr(a.billNumber)}</Link></TableCell>
                          <TableCell className="num">{tr(formatDate(a.billDate))}</TableCell>
                          <TableCell className="text-end"><Money value={rs(a.amount)} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter>
                      <TableRow><TableCell colSpan={2}>{tr("Applied")}</TableCell><TableCell className="text-end"><Money value={sumRs(p.allocations, (a) => a.amount)} /></TableCell></TableRow>
                      {rs(p.unallocated) > 0 && <TableRow><TableCell colSpan={2}>{tr("Not applied to a bill (counts on the khata)")}</TableCell><TableCell className="text-end"><Money value={rs(p.unallocated)} className="text-success" /></TableCell></TableRow>}
                    </TableFooter>
                  </Table>
                )}
                {p.status === "REVERSED" && <InfoNote tone="warning" className="mt-3">{tr("This payment was reversed. It no longer reduces any bill or the khata balance.")}</InfoNote>}
              </SectionCard>
              <div className="space-y-4">
                <SectionCard title={tr("Payment")}>
                  <DetailList
                    columns={1}
                    items={[
                      { label: "Amount", value: <Money value={rs(p.total)} className="font-semibold" /> },
                      ...p.lines.map((l, i) => ({ label: i === 0 ? "Paid by" : "and", value: <span>{tr(METHOD_LABELS[l.method])} {tr("into")} {tr(l.accountName)}: <Money value={rs(l.amount)} />{tr(l.externalRef ? ` (ref ${l.externalRef})` : "")}</span> })),
                      { label: "Reference", value: p.reference ?? "—" },
                      { label: "Notes", value: p.notes ?? "—" },
                      { label: "Entered", value: new Date(p.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Karachi" }) },
                    ]}
                  />
                </SectionCard>
                <AttachmentsCard entityType="payment" entityId={p.id} />
              </div>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}

/* ------------------------------------------------------------------ record a payment */

interface LineDraft {
  method: PaymentMethod;
  accountId: string;
  amount: number;
  externalRef: string;
}

type AllocMode = "auto" | "choose" | "none";

/**
 * Records a payment from a customer. It can clear the oldest bills first, go to bills
 * the user picks (part-payments allowed), or be kept as an advance.
 */
export function RecordPaymentDialog({ customerId: fixedCustomer, billId, trigger }: { customerId?: string; billId?: string; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        {open && <PaymentForm fixedCustomer={fixedCustomer} billId={billId} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function PaymentForm({ fixedCustomer, billId, onDone }: { fixedCustomer?: string; billId?: string; onDone: () => void }) {
  const [customerId, setCustomerId] = useState<string | null>(fixedCustomer ?? null);
  const [customerLabel, setCustomerLabel] = useState<string | null>(null);
  const [date, setDate] = useState(todayPK());
  const [lines, setLines] = useState<LineDraft[]>([{ method: "CASH", accountId: "", amount: 0, externalRef: "" }]);
  const [mode, setMode] = useState<AllocMode>(billId ? "choose" : "auto");
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [key] = useIdempotencyKey();

  const accounts = useApi<{ accounts: MoneyAccount[] }>("/accounts/money");
  const bills = useApi<{ bills: BillListItem[] }>(customerId ? `/bills?customerId=${customerId}&limit=1000` : null);
  const customer = useApi<{ customer: { name: string; businessName: string | null; balance: string } }>(customerId ? `/customers/${customerId}` : null);

  const pending = (bills.data?.bills ?? []).filter((b) => b.status === "POSTED" && rs(b.pending) > 0).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
  const totalPaisa = lines.reduce((s, l) => s + Math.round(l.amount * 100), 0);
  const chosenPaisa = Object.values(chosen).reduce((s, n) => s + Math.round(n * 100), 0);
  const balance = customer.data ? rs(customer.data.customer.balance) : null;

  // Pre-fill "pay this bill" from the bill page.
  const [prefilled, setPrefilled] = useState(false);
  if (!prefilled && billId && bills.data) {
    setPrefilled(true);
    const b = pending.find((x) => x.id === billId);
    if (b) {
      setChosen({ [b.id]: rs(b.pending) });
      setLines((ls) => ls.map((l, i) => (i === 0 ? { ...l, amount: rs(b.pending) } : l)));
    }
  }

  // Oldest-first preview, so the user sees what "auto" will do before saving.
  const autoPreview: Array<{ bill: BillListItem; amount: number }> = [];
  {
    let left = totalPaisa;
    for (const b of pending) {
      if (left <= 0) break;
      const a = Math.min(left, toPaisa(b.pending));
      autoPreview.push({ bill: b, amount: fromPaisa(a) });
      left -= a;
    }
  }
  const advancePaisa = mode === "none" ? totalPaisa : mode === "auto" ? totalPaisa - Math.round(autoPreview.reduce((s, a) => s + a.amount, 0) * 100) : totalPaisa - chosenPaisa;

  const accountsFor = (m: PaymentMethod) => (accounts.data?.accounts ?? []).filter((a) => a.isActive && METHOD_ACCOUNT_KINDS[m].includes(a.kind));
  const setLine = (i: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const problems: string[] = [];
  if (!customerId) problems.push("Choose the customer");
  if (totalPaisa <= 0) problems.push("Enter the amount received");
  lines.forEach((l) => {
    const options = accountsFor(l.method);
    if (l.amount > 0 && options.length === 0) problems.push(`No ${l.method === "CASH" ? "cash" : "bank or wallet"} account is set up for ${METHOD_LABELS[l.method]}. Add one on the Cash & Bank Accounts page (/money-accounts).`);
  });
  if (mode === "choose" && chosenPaisa > totalPaisa) problems.push("The amounts for the bills add up to more than the payment");
  if (mode === "choose" && chosenPaisa === 0 && totalPaisa > 0) problems.push("Enter how much goes to each bill, or choose another option");

  const save = async (confirmDuplicate = false) => {
    if (problems.length || !customerId) return;
    setBusy(true);
    setError(null);
    const body = {
      customerId,
      date,
      lines: lines
        .filter((l) => l.amount > 0)
        .map((l) => ({ method: l.method, accountId: l.accountId || accountsFor(l.method)[0]?.id, amount: toAmount(l.amount), externalRef: l.externalRef.trim() || undefined })),
      allocations: mode === "choose" ? Object.entries(chosen).filter(([, n]) => n > 0).map(([id, n]) => ({ billId: id, amount: toAmount(n) })) : mode,
      reference: reference.trim() || undefined,
      notes: notes.trim() || undefined,
      confirmDuplicate,
    };
    try {
      const r = await api<{ payment: Payment }>("/payments", { method: "POST", body, idempotencyKey: key });
      refreshAll();
      toast.success(tr(`Payment ${r.payment.number} recorded`), { description: `${r.payment.customerName}: Rs ${rs(r.payment.total).toLocaleString("en-US")}` });
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.code === "POSSIBLE_DUPLICATE") setDuplicateWarning(e.message);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{tr("Record a payment")}</DialogTitle>
        <DialogDescription>{tr("Money received from a customer. It is saved to the record book straight away.")}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
          <Field label={tr("Customer")} htmlFor="pay-customer" required>
            {fixedCustomer ? (
              <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm font-medium">{tr(customer.data ? customer.data.customer.businessName || customer.data.customer.name : "…")}</div>
            ) : (
              <CustomerPicker id="pay-customer" value={customerId} label={tr(customerLabel)} onChange={(id, label) => { setCustomerId(id); setCustomerLabel(label); setChosen({}); }} />
            )}
          </Field>
          <Field label={tr("Date")} htmlFor="pay-date" required>
            <Input id="pay-date" type="date" max={todayPK()} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {balance !== null && (
          <p className="text-sm text-muted-foreground">
            {tr("Balance now:")} <Money value={balance} className={balance > 0 ? "font-medium text-destructive" : "font-medium text-success"} />
            {pending.length > 0 && <> {tr("on")} {pending.length} {tr("pending bill")}{tr(pending.length > 1 ? "s" : "")}</>}
          </p>
        )}

        <div className="space-y-2">
          {lines.map((l, i) => {
            const options = accountsFor(l.method);
            return (
              <div key={i} className="grid grid-cols-1 gap-2 rounded-lg border p-3 sm:grid-cols-[140px_minmax(0,1fr)_140px_auto]">
                <Field label={tr(i === 0 ? "Paid by" : "And")} htmlFor={`pay-m-${i}`}>
                  <Select value={l.method} onValueChange={(m) => setLine(i, { method: m as PaymentMethod, accountId: "" })}>
                    <SelectTrigger id={`pay-m-${i}`} className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{tr(METHOD_LABELS[m])}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label={tr("Into account")} htmlFor={`pay-a-${i}`}>
                  <Select value={l.accountId || options[0]?.id || ""} onValueChange={(a) => setLine(i, { accountId: a })} disabled={options.length === 0}>
                    <SelectTrigger id={`pay-a-${i}`} className="w-full"><SelectValue placeholder={tr(options.length ? "Choose" : "None set up")} /></SelectTrigger>
                    <SelectContent>{options.map((a) => <SelectItem key={a.id} value={a.id}>{tr(a.name)}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label={tr("Amount (Rs)")} htmlFor={`pay-amt-${i}`}>
                  <NumberInput id={`pay-amt-${i}`} value={l.amount} onValueChange={(n) => setLine(i, { amount: n })} autoFocus={i === 0 && !!fixedCustomer} />
                </Field>
                <div className="flex items-end">
                  {lines.length > 1 && <Button type="button" variant="ghost" size="icon-sm" aria-label={tr("Remove this method")} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button>}
                </div>
                {l.method !== "CASH" && (
                  <Field label={tr("Transaction / cheque no.")} htmlFor={`pay-ref-${i}`} className="sm:col-span-2">
                    <Input id={`pay-ref-${i}`} value={l.externalRef} onChange={(e) => setLine(i, { externalRef: e.target.value })} />
                  </Field>
                )}
              </div>
            );
          })}
          {lines.length < 5 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setLines((ls) => [...ls, { method: "BANK_TRANSFER", accountId: "", amount: 0, externalRef: "" }])}>
              <Plus /> {tr("Part paid another way")}
            </Button>
          )}
        </div>

        <div className="space-y-2">
          <Label>{tr("Which bills does it pay?")}</Label>
          <RadioGroup value={mode} onValueChange={(m) => setMode(m as AllocMode)} className="gap-1.5">
            <label className="flex items-start gap-2 text-sm"><RadioGroupItem value="auto" className="mt-0.5" /> <span><span className="font-medium">{tr("Oldest bills first")}</span> <span className="text-muted-foreground">{tr("(as on a paper khata)")}</span></span></label>
            <label className="flex items-start gap-2 text-sm"><RadioGroupItem value="choose" className="mt-0.5" /> <span className="font-medium">{tr("Let me choose the bills")}</span></label>
            <label className="flex items-start gap-2 text-sm"><RadioGroupItem value="none" className="mt-0.5" /> <span><span className="font-medium">{tr("Don't apply it to a bill")}</span> <span className="text-muted-foreground">{tr("(e.g. against the opening balance, or an advance)")}</span></span></label>
          </RadioGroup>
        </div>

        {customerId && mode !== "none" && (
          <div className="rounded-lg border">
            {pending.length === 0 ? (
              <p className="p-3 text-sm text-muted-foreground">{tr(bills.loading ? "Loading bills…" : "This customer has no pending bills. The payment will reduce the khata balance without being applied to a bill.")}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow><TableHead>{tr("Bill")}</TableHead><TableHead className="hidden sm:table-cell">{tr("Date")}</TableHead><TableHead className="text-end">{tr("Pending")}</TableHead><TableHead className="w-28 text-end sm:w-36">{tr(mode === "auto" ? "Will pay" : "Pay")}</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {pending.map((b) => {
                    const auto = autoPreview.find((a) => a.bill.id === b.id)?.amount ?? 0;
                    return (
                      <TableRow key={b.id}>
                        <TableCell className="num">
                          <div>{tr(b.number)}{b.bookRef ? <span className="text-xs text-muted-foreground"> {tr("· book")} {tr(b.bookRef)}</span> : null}</div>
                          <div className="text-[11px] text-muted-foreground sm:hidden">{tr(formatDate(b.date))}</div>
                        </TableCell>
                        <TableCell className="num hidden sm:table-cell">{tr(formatDate(b.date))}</TableCell>
                        <TableCell className="text-end"><Money value={rs(b.pending)} /></TableCell>
                        <TableCell className="text-end">
                          {mode === "auto" ? (
                            <Money value={auto} hideZero />
                          ) : (
                            <div className="flex items-center justify-end gap-1">
                              <NumberInput aria-label={tr(`Amount for ${b.number}`)} className="h-8 w-24 text-end" value={chosen[b.id] ?? 0} onValueChange={(n) => setChosen((c) => ({ ...c, [b.id]: Math.min(n, rs(b.pending)) }))} />
                              <Button type="button" variant="ghost" size="icon-sm" aria-label={tr(`Pay all of ${b.number}`)} title={tr("Pay this bill in full")} onClick={() => setChosen((c) => ({ ...c, [b.id]: rs(b.pending) }))}><Check /></Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        )}
        {totalPaisa > 0 && advancePaisa > 0 && (
          <p className="text-sm text-muted-foreground">
            {tr("Rs")} {tr(fromPaisa(advancePaisa).toLocaleString("en-US", { minimumFractionDigits: 2 }))} {tr("isn't applied to a bill. It still reduces the khata balance")}
            {balance !== null && toPaisa(toAmount(balance)) < totalPaisa ? <>{tr(", and anything beyond what is owed is held as an")} <span className="text-success">{tr("advance")}</span></> : <> {tr("(for example an opening balance from the paper khata)")}</>}{tr(". It can be applied to later bills.")}
          </p>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={tr("Reference")} htmlFor="pay-ref" hint={tr("Optional, e.g. receipt book number")}>
            <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field label={tr("Note")} htmlFor="pay-notes">
            <Input id="pay-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>

        {duplicateWarning && (
          <InfoNote tone="warning">
            {tr(duplicateWarning)}
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void save(true)}>{tr("Yes, it's a separate payment")}</Button>
              <Button size="sm" variant="ghost" onClick={onDone}>{tr("Don't save")}</Button>
            </div>
          </InfoNote>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        {problems.length > 0 && totalPaisa > 0 && <p className="text-xs text-muted-foreground">{tr(problems[0])}</p>}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>{tr("Cancel")}</Button>
        <Button onClick={() => void save()} disabled={busy || problems.length > 0 || !!duplicateWarning}>
          {tr("Save payment")} {totalPaisa > 0 && <>{tr("of Rs")} {tr(fromPaisa(totalPaisa).toLocaleString("en-US"))}</>}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Applies an advance (the unapplied part of an earlier payment) to bills. */
function AllocateAdvanceDialog({ payment }: { payment: Payment }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const bills = useApi<{ bills: BillListItem[] }>(open ? `/bills?customerId=${payment.customerId}&limit=1000` : null);
  const pending = (bills.data?.bills ?? []).filter((b) => b.status === "POSTED" && rs(b.pending) > 0);
  const apply = async () => {
    setBusy(true);
    try {
      await api(`/payments/${payment.id}/allocations`, { method: "POST", body: { allocations: "auto" } });
      refreshAll();
      toast.success(tr("Advance applied to the oldest pending bills"));
      setOpen(false);
    } catch (e) {
      toast.error(tr("Not applied"), { description: tr(errorMessage(e)) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8">{tr("Apply to bills")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Apply to bills")}</DialogTitle>
          <DialogDescription>
            <Money value={rs(payment.unallocated)} /> {tr("of")} {tr(payment.number)} {tr("isn't applied to any bill yet. It will clear this customer's oldest pending bills first.")}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm">{tr(bills.loading ? "Checking bills…" : pending.length ? `${pending.length} pending bill(s), Rs ${sumRs(pending, (b) => b.pending).toLocaleString("en-US")} in total.` : "This customer has no pending bills right now.")}</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{tr("Cancel")}</Button>
          <Button onClick={() => void apply()} disabled={busy || pending.length === 0}>{tr("Apply")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ customer picker */

/** Searches customers in the record book as you type. */
export function CustomerPicker({ id, value, label, onChange, allowWalkIn = false }: { id?: string; value: string | null; label: string | null; onChange: (id: string | null, label: string | null) => void; allowWalkIn?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const results = useApi<{ customers: CustomerListItem[] }>(open ? `/customers?limit=30${q.trim().length >= 1 ? `&q=${encodeURIComponent(q.trim())}` : ""}` : null);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} className={cn("w-full justify-between font-normal", !value && !label && "text-muted-foreground")}>
          <span className="truncate">{tr(label ?? (value ? "Selected customer" : allowWalkIn ? "Walk-in customer (cash)" : "Search a customer…"))}</span>
          <ChevronsUpDown className="size-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(20rem,calc(100vw-2rem))] p-0 sm:w-[--radix-popover-trigger-width] sm:min-w-72" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder={tr("Name, phone or code…")} value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>{tr(results.loading ? "Searching…" : "No customer found.")}</CommandEmpty>
            <CommandGroup>
              {allowWalkIn && (
                <CommandItem value="__walkin" onSelect={() => { onChange(null, null); setOpen(false); }}>
                  <Check className={cn(!value ? "opacity-100" : "opacity-0")} /> {tr("Walk-in customer (must pay in full)")}
                </CommandItem>
              )}
              {(results.data?.customers ?? []).map((c) => (
                <CommandItem key={c.id} value={c.id} disabled={!c.isActive} onSelect={() => { onChange(c.id, c.businessName || c.name); setOpen(false); }}>
                  <Check className={cn(value === c.id ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1 truncate">{tr(c.businessName || c.name)} <span className="text-xs text-muted-foreground">{tr(c.code)}</span></span>
                  <Money value={rs(c.balance)} decimals={0} className={cn("text-xs", rs(c.balance) > 0 && "text-destructive")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
