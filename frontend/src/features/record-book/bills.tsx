"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { BookUser, Ban, FileText, HandCoins, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { Field } from "@/components/shared/form-field";
import { ConfirmationDialog, DetailList, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { api, errorMessage } from "@/lib/api/client";
import { fromPaisa, lineAmountPaisa, rs, sumRs, toAmount } from "@/lib/api/money";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import { METHOD_ACCOUNT_KINDS, METHOD_LABELS, PAYMENT_METHODS, type Bill, type BillListItem, type MoneyAccount, type PaymentMethod, type PaymentState } from "@/lib/api/types";
import { formatDate } from "@/lib/domain/format";
import { BILL_STATE_LABELS, BillStateBadge, Loaded, NotFound, displayPhone, isRecordId, todayPK, useIdempotencyKey } from "./common";
import { CustomerPicker, RecordPaymentDialog } from "./payments";

/* ------------------------------------------------------------------ list */

export function billColumns({ withCustomer }: { withCustomer: boolean }): Column<BillListItem>[] {
  const cols: Column<BillListItem>[] = [
    {
      id: "number",
      header: "Bill no.",
      cell: (b) => (
        <div>
          <span className="num font-medium text-primary">{b.number}</span>
          {b.bookRef && <div className="text-xs text-muted-foreground">Book no. {b.bookRef}</div>}
          <div className="text-xs text-muted-foreground xl:hidden">{formatDate(b.date)}</div>
        </div>
      ),
      sortValue: (b) => b.number,
      exportValue: (b) => (b.bookRef ? `${b.number} (book ${b.bookRef})` : b.number),
    },
    { id: "date", header: "Date", cell: (b) => <span className="num">{formatDate(b.date)}</span>, sortValue: (b) => `${b.date}${b.number}`, exportValue: (b) => b.date, hideBelow: "xl" },
  ];
  if (withCustomer)
    cols.push({
      id: "customer",
      header: "Customer",
      cell: (b) =>
        b.isWalkIn ? (
          <div><div className="line-clamp-1 font-medium">{b.customerName}</div><div className="text-xs text-muted-foreground">Walk-in, no khata</div></div>
        ) : (
          <div className="min-w-0">
            <div className="line-clamp-1 font-medium">{b.customerName}</div>
            <Link href={`/customers/${b.customerId}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary hover:underline"><BookUser className="size-3" /> Open khata</Link>
          </div>
        ),
      sortValue: (b) => b.customerName,
    });
  cols.push(
    { id: "total", header: "Bill amount", cell: (b) => <Money value={rs(b.total)} className={b.status === "CANCELLED" ? "text-muted-foreground line-through" : "font-medium"} />, sortValue: (b) => rs(b.total), align: "right" },
    { id: "paid", header: "Paid", cell: (b) => <Money value={rs(b.paid)} hideZero className="text-success" />, sortValue: (b) => rs(b.paid), align: "right", hideBelow: "xl" },
    { id: "pending", header: "Pending", cell: (b) => <Money value={rs(b.pending)} hideZero className="font-semibold text-destructive" />, sortValue: (b) => rs(b.pending), align: "right" },
    { id: "state", header: "Status", cell: (b) => <BillStateBadge state={b.paymentState} />, sortValue: (b) => b.paymentState, exportValue: (b) => BILL_STATE_LABELS[b.paymentState] },
  );
  return cols;
}

export function BillsListView() {
  const [filter, setFilter] = useDateFilter("this_month", todayPK());
  const state = useApi<{ bills: BillListItem[]; total: number }>(`/bills?from=${filter.range.from}&to=${filter.range.to}&limit=1000`);
  const canBill = useCan("bills.create");
  const filters: FilterDef<BillListItem>[] = [
    { id: "state", label: "Payment", options: (["PAID", "PARTIAL", "PENDING", "CANCELLED"] as PaymentState[]).map((s) => ({ value: s, label: BILL_STATE_LABELS[s] })), predicate: (b, v) => b.paymentState === v },
    { id: "who", label: "Customer type", options: [{ value: "khata", label: "Khata customers" }, { value: "walkin", label: "Walk-in" }], predicate: (b, v) => (v === "walkin" ? b.isWalkIn : !b.isWalkIn) },
  ];
  return (
    <>
      <PageHeader
        title="Bills"
        description="Every customer bill on record, with what has been paid and what is still pending."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} today={todayPK()} />
            {canBill && <Button asChild size="sm" className="h-8"><Link href="/bills/new"><Plus /> Record a bill</Link></Button>}
          </>
        }
      />
      <Loaded state={state}>
        {({ bills, total }) => {
          const live = bills.filter((b) => b.status === "POSTED");
          const pendingBills = live.filter((b) => rs(b.pending) > 0);
          return (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Billed" value={<Money value={sumRs(live, (b) => b.total)} decimals={0} />} hint={`${live.length} bills in this period`} />
                <StatCard label="Paid on these bills" emphasis="success" value={<Money value={sumRs(live, (b) => b.paid)} decimals={0} />} hint={`${live.filter((b) => b.paymentState === "PAID").length} fully paid`} />
                <StatCard label="Still pending" emphasis="danger" value={<Money value={sumRs(live, (b) => b.pending)} decimals={0} />} hint={`${pendingBills.length} bills not fully paid`} featured={pendingBills.length > 0} />
                <StatCard label="Cancelled" value={bills.length - live.length} hint="Kept on record, not counted" />
              </div>
              {total > bills.length && <InfoNote className="mb-3">Showing {bills.length} of {total} bills. Narrow the date range to see the rest.</InfoNote>}
              <DataTable
                data={bills}
                columns={billColumns({ withCustomer: true })}
                getRowId={(b) => b.id}
                searchText={(b) => `${b.number} ${b.bookRef ?? ""} ${b.customerName}`}
                searchPlaceholder="Bill no., book no. or customer…"
                filters={filters}
                defaultSort={{ id: "date", desc: true }}
                rowHref={(b) => `/bills/${b.id}`}
                exportFileName="bills"
                emptyTitle="No bills in this period"
                emptyDescription="Record bills from the bill book to see them here."
                emptyAction={canBill ? <Button asChild size="sm"><Link href="/bills/new"><Plus /> Record a bill</Link></Button> : undefined}
                footer={(r) => {
                  const posted = r.filter((b) => b.status === "POSTED");
                  return { number: <span className="text-xs">{r.length} bills</span>, total: <Money value={sumRs(posted, (b) => b.total)} />, paid: <Money value={sumRs(posted, (b) => b.paid)} />, pending: <Money value={sumRs(posted, (b) => b.pending)} className="font-semibold" /> };
                }}
              />
              <InfoNote className="mt-3">&ldquo;Paid&rdquo; is the total of the payments applied to each bill. A bill&apos;s amount never changes; payments are added on top of it.</InfoNote>
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/* ------------------------------------------------------------------ detail */

export function BillDetailView({ id }: { id: string }) {
  const valid = isRecordId(id);
  const state = useApi<{ bill: Bill }>(valid ? `/bills/${id}` : null);
  const canCancel = useCan("bills.cancel");
  const canPay = useCan("payments.create");
  if (!valid) return <NotFound entity="Bill" backHref="/bills" />;
  return (
    <Loaded state={state} entity="Bill" backHref="/bills">
      {({ bill: b }) => {
        const livePayments = b.payments.filter((p) => p.status === "POSTED");
        const cancel = async (reason: string) => {
          try {
            await api(`/bills/${b.id}/cancel`, { method: "POST", body: { reason } });
            refreshAll();
            toast.success(`Bill ${b.number} cancelled`, { description: "It stays on record but no longer counts on the khata." });
          } catch (e) {
            toast.error("Bill not cancelled", { description: errorMessage(e) });
          }
        };
        return (
          <>
            <PageHeader
              title={`Bill ${b.number}`}
              breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: b.number }]}
              description={<>{formatDate(b.date)} · {b.isWalkIn ? b.customerName : <Link className="font-medium text-foreground hover:underline" href={`/customers/${b.customerId}`}>{b.customerName}</Link>}{b.bookRef && <> · bill book no. <span className="num">{b.bookRef}</span></>}</>}
              meta={<BillStateBadge state={b.paymentState} />}
              actions={
                b.status === "POSTED" && (
                  <>
                    {!b.isWalkIn && (
                      <Button asChild variant="outline" size="sm" className="h-8"><Link href={`/customers/${b.customerId}`}><BookUser /> Open khata</Link></Button>
                    )}
                    {canCancel && (
                      <ConfirmationDialog
                        trigger={<Button variant="outline" size="sm" className="h-8 text-destructive"><Ban /> Cancel bill</Button>}
                        title={`Cancel bill ${b.number}?`}
                        description={
                          livePayments.length ? (
                            <>Payments {livePayments.map((p) => p.number).join(", ")} are applied to this bill. Reverse them first (open each payment), then cancel the bill.</>
                          ) : (
                            <>The bill stays on record, marked cancelled with your reason, and <Money value={rs(b.total)} /> is taken off the customer&apos;s balance. This can&apos;t be undone; re-enter the bill if needed.</>
                          )
                        }
                        confirmLabel="Cancel bill"
                        destructive
                        requireReason
                        onConfirm={(reason) => void cancel(reason)}
                      />
                    )}
                    {canPay && !b.isWalkIn && rs(b.pending) > 0 && <RecordPaymentDialog customerId={b.customerId} billId={b.id} trigger={<Button size="sm" className="h-8"><HandCoins /> Record payment</Button>} />}
                  </>
                )
              }
            />
            {b.status === "CANCELLED" && <InfoNote tone="warning" className="mb-4">Cancelled {b.cancelledAt ? formatDate(b.cancelledAt.slice(0, 10)) : ""}. Reason: {b.cancelReason}. This bill no longer counts on the khata or in totals.</InfoNote>}
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              <StatCard label="Bill amount" value={<Money value={rs(b.total)} />} />
              <StatCard label="Paid" emphasis="success" value={<Money value={rs(b.paid)} />} hint={`${livePayments.length} payment${livePayments.length === 1 ? "" : "s"}`} />
              <StatCard label="Pending" emphasis="danger" featured={rs(b.pending) > 0} value={<Money value={rs(b.pending)} />} />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
              <SectionCard title="What was billed" contentClassName="p-0">
                <Table>
                  <TableHeader>
                    <TableRow><TableHead className="w-10">#</TableHead><TableHead>Item</TableHead><TableHead className="hidden text-end md:table-cell">Qty</TableHead><TableHead className="hidden text-end md:table-cell">Rate</TableHead><TableHead className="text-end">Amount</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {b.lines.map((l) => (
                      <TableRow key={l.lineNo}>
                        <TableCell className="num text-muted-foreground">{l.lineNo}</TableCell>
                        <TableCell dir="auto">{l.description}<div className="text-xs text-muted-foreground md:hidden">{l.qty ? `${Number(l.qty)} ${l.unit ?? ""} × ${Number(l.rate)}` : ""}</div></TableCell>
                        <TableCell className="num hidden text-end md:table-cell">{l.qty ? `${Number(l.qty)} ${l.unit ?? ""}` : "—"}</TableCell>
                        <TableCell className="num hidden text-end md:table-cell">{l.rate ? Number(l.rate).toLocaleString("en-US", { maximumFractionDigits: 6 }) : "—"}</TableCell>
                        <TableCell className="text-end"><Money value={rs(l.amount)} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    {(rs(b.discount) > 0 || rs(b.charges) > 0) && <SumRow label="Subtotal" value={rs(b.subtotal)} />}
                    {rs(b.discount) > 0 && <SumRow label="Discount" value={-rs(b.discount)} />}
                    {rs(b.charges) > 0 && <SumRow label="Delivery / other charges" value={rs(b.charges)} />}
                    <SumRow label="Bill total" value={rs(b.total)} strong />
                  </TableFooter>
                </Table>
              </SectionCard>
              <div className="space-y-4">
                <SectionCard title="Payments against this bill">
                  {b.payments.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No payment yet.</p>
                  ) : (
                    <ul className="divide-y text-sm">
                      {b.payments.map((p) => (
                        <li key={`${p.paymentId}-${p.amount}`} className="flex items-center justify-between gap-2 py-2">
                          <span>
                            <Link className="num text-primary hover:underline" href={`/sales/payments/${p.paymentId}`}>{p.number}</Link>
                            <span className="text-xs text-muted-foreground"> · {formatDate(p.date)}{p.status === "REVERSED" && " · reversed"}</span>
                          </span>
                          <Money value={rs(p.amount)} className={p.status === "REVERSED" ? "text-muted-foreground line-through" : "text-success"} />
                        </li>
                      ))}
                    </ul>
                  )}
                </SectionCard>
                <SectionCard title="Record">
                  <DetailList columns={1} items={[{ label: "Customer phone", value: displayPhone(b.customerPhone) }, { label: "Notes", value: b.notes ?? "—" }, { label: "Entered", value: new Date(b.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Karachi" }) }]} />
                </SectionCard>
              </div>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}

function SumRow({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={2} className={strong ? "font-semibold" : "text-muted-foreground"}>{label}</TableCell>
      <TableCell className="hidden md:table-cell" colSpan={2} />
      <TableCell className="text-end"><Money value={value} className={strong ? "font-semibold" : undefined} /></TableCell>
    </TableRow>
  );
}

/* ------------------------------------------------------------------ record a bill */

interface LineDraft {
  description: string;
  qty: string;
  unit: string;
  rate: string;
  lump: number;
}

const emptyLine = (): LineDraft => ({ description: "", qty: "", unit: "", rate: "", lump: 0 });
const QTY = /^\d*\.?\d{0,4}$/;
const RATE = /^\d*\.?\d{0,6}$/;

/** Line amount in paisa: qty × rate when both are filled, otherwise the lump-sum amount. */
function linePaisa(l: LineDraft): number | null {
  const q = l.qty.replace(/\.$/, "");
  const r = l.rate.replace(/\.$/, "");
  if (q && r) return lineAmountPaisa(q, r);
  if (!q && !r) return Math.round(l.lump * 100);
  return null;
}

/** Enter a bill written in the shop's bill book, line by line, with any money taken at the counter. */
export function NewBillView() {
  const router = useRouter();
  const params = useSearchParams();
  const initialCustomer = params.get("customer");
  const [customerId, setCustomerId] = useState<string | null>(initialCustomer && isRecordId(initialCustomer) ? initialCustomer : null);
  const [customerLabel, setCustomerLabel] = useState<string | null>(null);
  const [walkInName, setWalkInName] = useState("");
  const [date, setDate] = useState(todayPK());
  const [bookRef, setBookRef] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine(), emptyLine(), emptyLine()]);
  const [discount, setDiscount] = useState(0);
  const [charges, setCharges] = useState(0);
  const [notes, setNotes] = useState("");
  const [paidNow, setPaidNow] = useState(false);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("CASH");
  const [payAccount, setPayAccount] = useState("");
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [key] = useIdempotencyKey();

  const preset = useApi<{ customer: { name: string; businessName: string | null; balance: string } }>(customerId && !customerLabel ? `/customers/${customerId}` : null);
  const label = customerLabel ?? (preset.data ? preset.data.customer.businessName || preset.data.customer.name : null);
  const accounts = useApi<{ accounts: MoneyAccount[] }>("/accounts/money");
  const accountOptions = (accounts.data?.accounts ?? []).filter((a) => a.isActive && METHOD_ACCOUNT_KINDS[payMethod].includes(a.kind));

  const filled = lines.filter((l) => l.description.trim() || l.qty || l.rate || l.lump);
  const amounts = filled.map(linePaisa);
  const subtotal = amounts.reduce<number>((s, a) => s + (a ?? 0), 0);
  const total = subtotal - Math.round(discount * 100) + Math.round(charges * 100);
  const walkIn = !customerId;
  const paying = walkIn || paidNow;
  const payPaisa = walkIn ? total : Math.round((payAmount ?? fromPaisa(total)) * 100);

  const problems: string[] = [];
  if (filled.length === 0) problems.push("Add at least one line");
  filled.forEach((l, i) => {
    if (!l.description.trim()) problems.push(`Line ${i + 1}: describe the item`);
    if (amounts[i] === null) problems.push(`Line ${i + 1}: enter both quantity and rate, or only an amount`);
    else if ((amounts[i] ?? 0) <= 0) problems.push(`Line ${i + 1}: the amount must be more than zero`);
  });
  if (Math.round(discount * 100) > subtotal) problems.push("The discount is more than the bill");
  if (total <= 0 && filled.length) problems.push("The bill total must be more than zero");
  if (paying && accountOptions.length === 0) problems.push(`No account is set up for ${METHOD_LABELS[payMethod]}. Add one under Cash & Bank Accounts.`);
  if (paying && payPaisa > total) problems.push("The amount paid is more than the bill");

  const setLine = (i: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const save = async () => {
    if (problems.length) return;
    setBusy(true);
    setError(null);
    const body = {
      customerId: customerId ?? undefined,
      walkInName: walkIn ? walkInName.trim() || undefined : undefined,
      date,
      bookRef: bookRef.trim() || undefined,
      lines: filled.map((l) => {
        const q = l.qty.replace(/\.$/, "");
        const r = l.rate.replace(/\.$/, "");
        return q && r ? { description: l.description.trim(), qty: q, rate: r, unit: l.unit.trim() || undefined } : { description: l.description.trim(), amount: toAmount(l.lump), unit: l.unit.trim() || undefined };
      }),
      discount: discount ? toAmount(discount) : undefined,
      charges: charges ? toAmount(charges) : undefined,
      notes: notes.trim() || undefined,
      paidNow: paying && payPaisa > 0 ? [{ method: payMethod, accountId: payAccount || accountOptions[0]!.id, amount: toAmount(fromPaisa(payPaisa)) }] : undefined,
    };
    try {
      const r = await api<{ bill: Bill }>("/bills", { method: "POST", body, idempotencyKey: key });
      refreshAll();
      toast.success(`Bill ${r.bill.number} recorded`, { description: `${r.bill.customerName}: Rs ${rs(r.bill.total).toLocaleString("en-US")} · ${BILL_STATE_LABELS[r.bill.paymentState]}` });
      router.push(`/bills/${r.bill.id}`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Record a Bill" breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: "Record a bill" }]} description="Copy a bill from the bill book into the record. Once saved, its amount can't be changed; a wrong bill is cancelled with a reason and entered again." />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
        className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]"
      >
        <div className="space-y-4">
          <SectionCard title="Bill">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_170px_150px]">
              <Field label="Customer" htmlFor="bill-customer" hint={walkIn ? "Walk-in bills must be paid in full. Choose a customer to put it on their khata." : undefined}>
                <CustomerPicker id="bill-customer" value={customerId} label={label} allowWalkIn onChange={(id, l) => { setCustomerId(id); setCustomerLabel(l); }} />
              </Field>
              <Field label="Bill date" htmlFor="bill-date" required>
                <Input id="bill-date" type="date" max={todayPK()} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Bill book no." htmlFor="bill-book" hint="Number printed on the paper bill">
                <Input id="bill-book" value={bookRef} onChange={(e) => setBookRef(e.target.value)} />
              </Field>
              {walkIn && (
                <Field label="Name on the bill" htmlFor="bill-walkin" className="md:col-span-3" hint="Optional">
                  <Input id="bill-walkin" value={walkInName} onChange={(e) => setWalkInName(e.target.value)} />
                </Field>
              )}
            </div>
          </SectionCard>

          <SectionCard title="Items" description="Enter quantity and rate, or leave them empty and type the amount directly. Urdu descriptions are fine." contentClassName="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">#</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-24 text-end">Qty</TableHead>
                  <TableHead className="hidden w-20 sm:table-cell">Unit</TableHead>
                  <TableHead className="w-28 text-end">Rate</TableHead>
                  <TableHead className="w-36 text-end">Amount</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => {
                  const a = linePaisa(l);
                  const computed = !!(l.qty && l.rate);
                  return (
                    <TableRow key={i} className="hover:bg-transparent">
                      <TableCell className="num text-muted-foreground">{i + 1}</TableCell>
                      <TableCell><Input aria-label={`Line ${i + 1} description`} dir="auto" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} className="h-8" /></TableCell>
                      <TableCell><Input aria-label={`Line ${i + 1} quantity`} inputMode="decimal" className="num h-8 text-end" value={l.qty} onChange={(e) => QTY.test(e.target.value) && setLine(i, { qty: e.target.value })} /></TableCell>
                      <TableCell className="hidden sm:table-cell"><Input aria-label={`Line ${i + 1} unit`} className="h-8" placeholder="pcs" value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} /></TableCell>
                      <TableCell><Input aria-label={`Line ${i + 1} rate`} inputMode="decimal" className="num h-8 text-end" value={l.rate} onChange={(e) => RATE.test(e.target.value) && setLine(i, { rate: e.target.value })} /></TableCell>
                      <TableCell className="text-end">
                        {computed ? (
                          a === null ? <span className="text-xs text-destructive">Check qty/rate</span> : <Money value={fromPaisa(a)} />
                        ) : (
                          <NumberInput aria-label={`Line ${i + 1} amount`} className="h-8 text-end" value={l.lump} onValueChange={(n) => setLine(i, { lump: n })} disabled={!!(l.qty || l.rate)} />
                        )}
                      </TableCell>
                      <TableCell>{lines.length > 1 && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button>}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <div className="border-t px-4 py-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setLines((ls) => [...ls, emptyLine()])} disabled={lines.length >= 100}><Plus /> Add line</Button>
            </div>
          </SectionCard>
          <SectionCard title="Notes">
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Notes" placeholder="Optional, e.g. vehicle number or delivery address" />
          </SectionCard>
        </div>

        <div className="space-y-4 xl:sticky xl:top-20">
          <SectionCard title="Total">
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Items</span><Money value={fromPaisa(subtotal)} /></div>
              <Field label="Discount (Rs)" htmlFor="bill-disc"><NumberInput id="bill-disc" value={discount} onValueChange={setDiscount} /></Field>
              <Field label="Delivery / cutting / other charges (Rs)" htmlFor="bill-chg"><NumberInput id="bill-chg" value={charges} onValueChange={setCharges} /></Field>
              <div className="flex justify-between border-t pt-3 text-base font-semibold"><span>Bill total</span><Money value={fromPaisa(total)} /></div>
            </div>
          </SectionCard>
          <SectionCard title="Paid at the counter">
            <div className="space-y-3">
              {walkIn ? (
                <p className="text-sm text-muted-foreground">A walk-in bill is paid in full: <strong><Money value={fromPaisa(Math.max(total, 0))} /></strong>.</p>
              ) : (
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>Customer paid something now</span>
                  <Switch checked={paidNow} onCheckedChange={setPaidNow} />
                </label>
              )}
              {paying && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Paid by" htmlFor="bill-pm">
                      <Select value={payMethod} onValueChange={(m) => { setPayMethod(m as PaymentMethod); setPayAccount(""); }}>
                        <SelectTrigger id="bill-pm" className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{METHOD_LABELS[m]}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field label="Into" htmlFor="bill-pa">
                      <Select value={payAccount || accountOptions[0]?.id || ""} onValueChange={setPayAccount} disabled={accountOptions.length === 0}>
                        <SelectTrigger id="bill-pa" className="w-full"><SelectValue placeholder="None set up" /></SelectTrigger>
                        <SelectContent>{accountOptions.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                  </div>
                  {!walkIn && (
                    <Field label="Amount paid now (Rs)" htmlFor="bill-pamt" hint={payAmount === null ? "Full bill. Change it for a part-payment." : undefined}>
                      <NumberInput id="bill-pamt" value={payAmount ?? fromPaisa(Math.max(total, 0))} onValueChange={setPayAmount} />
                    </Field>
                  )}
                  {!walkIn && total > 0 && (
                    <p className="text-sm">
                      {payPaisa >= total ? <>Bill will show as <strong>Paid</strong>.</> : <><Money value={fromPaisa(total - payPaisa)} className="font-semibold text-destructive" /> goes on the khata as pending.</>}
                    </p>
                  )}
                </>
              )}
              {!walkIn && !paidNow && total > 0 && <p className="text-sm text-muted-foreground">The full <Money value={fromPaisa(total)} /> goes on the khata as pending.</p>}
            </div>
          </SectionCard>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {problems.length > 0 && filled.length > 0 && <p className="text-xs text-muted-foreground">{problems[0]}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={busy || problems.length > 0}><FileText /> Save bill</Button>
            <Button type="button" variant="outline" asChild><Link href="/bills">Cancel</Link></Button>
          </div>
        </div>
      </form>
    </>
  );
}
