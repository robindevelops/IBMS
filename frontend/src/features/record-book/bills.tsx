"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Badge } from "@/components/ui/badge";
import { BookUser, Ban, Check, ChevronsUpDown, Eye, FileText, HandCoins, History, Pencil, Plus, Printer, Trash2, UserRound, X } from "lucide-react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column, type FilterDef, type SortOption } from "@/components/shared/data-table";
import { DateRangePicker, makeDateFilter, useDateFilter } from "@/components/shared/date-range-picker";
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
import { METHOD_ACCOUNT_KINDS, METHOD_LABELS, PAYMENT_METHODS, productLabel, type Product, type Bill, type BillListItem, type BillRevision, type MoneyAccount, type PaymentMethod, type PaymentState } from "@/lib/api/types";
import { formatDate, formatTime } from "@/lib/domain/format";
import { BILL_STATE_LABELS, BillStateBadge, Loaded, NotFound, displayPhone, isRecordId, todayPK, useIdempotencyKey } from "./common";
import { CustomerPicker, RecordPaymentDialog } from "./payments";
import { BillPaper } from "./print/bill-print-view";
import { WhatsAppBillButton } from "./whatsapp-bill";
import { AttachmentsCard } from "./attachments";
import { tr } from "@/lib/i18n";

/* ------------------------------------------------------------------ list */

export function billColumns({ withCustomer }: { withCustomer: boolean }): Column<BillListItem>[] {
  const cols: Column<BillListItem>[] = [
    {
      id: "number",
      header: "Bill no.",
      cell: (b) => (
        <div>
          <span className="num font-medium text-primary">{tr(b.number)}</span>
          {b.bookRef && <div className="text-xs text-muted-foreground">{tr("Book no.")} {tr(b.bookRef)}</div>}
          <div className="num text-xs text-muted-foreground xl:hidden">{tr(formatDate(b.date))}{formatTime(b.createdAt) && ` · ${formatTime(b.createdAt)}`}</div>
        </div>
      ),
      sortValue: (b) => b.number,
      exportValue: (b) => (b.bookRef ? `${b.number} (book ${b.bookRef})` : b.number),
    },
    {
      id: "date",
      header: "Date",
      cell: (b) => (
        <div>
          <span className="num">{tr(formatDate(b.date))}</span>
          {formatTime(b.createdAt) && <div className="num text-xs text-muted-foreground">{formatTime(b.createdAt)}</div>}
        </div>
      ),
      sortValue: (b) => `${b.date}|${b.createdAt ?? ""}|${b.number}`,
      exportValue: (b) => (formatTime(b.createdAt) ? `${b.date} ${formatTime(b.createdAt)}` : b.date),
      hideBelow: "xl",
    },
  ];
  if (withCustomer)
    cols.push({
      id: "customer",
      header: "Customer",
      cell: (b) =>
        b.isWalkIn ? (
          <div><div className="line-clamp-1 font-medium">{tr(b.customerName)}</div><div className="text-xs text-muted-foreground">{tr("Walk-in, no khata")}</div></div>
        ) : (
          <div className="min-w-0">
            <div className="line-clamp-1 font-medium">{tr(b.customerName)}</div>
            <Link href={`/customers/${b.customerId}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary hover:underline"><BookUser className="size-3" /> {tr("Open khata")}</Link>
          </div>
        ),
      sortValue: (b) => b.customerName,
    });
  cols.push(
    { id: "total", header: "Bill amount", cell: (b) => <Money value={rs(b.total)} className={b.status === "CANCELLED" ? "text-muted-foreground line-through" : "font-medium"} />, sortValue: (b) => rs(b.total), align: "right" },
    { id: "paid", header: "Paid", cell: (b) => <Money value={rs(b.paid)} hideZero className="text-success" />, sortValue: (b) => rs(b.paid), align: "right" },
    { id: "pending", header: "Pending", cell: (b) => <Money value={rs(b.pending)} hideZero className="font-semibold text-destructive" />, sortValue: (b) => rs(b.pending), align: "right" },
    { id: "state", header: "Status", cell: (b) => <BillStateBadge state={b.paymentState} />, sortValue: (b) => b.paymentState, exportValue: (b) => BILL_STATE_LABELS[b.paymentState] },
  );
  return cols;
}

/** A person who has bills: a khata customer, or a name typed on walk-in bills (all of them combined). */
interface BillName {
  customerId: string | null;
  isWalkIn: boolean;
  name: string;
  bills: number;
  lastDate: string;
}

/** Searches every name that appears on a bill, so walk-in buyers (e.g. "Huzaifa") can be picked too. */
function BillNamePicker({ value, onChange, onClear }: { value: BillName | null; onChange: (n: BillName) => void; onClear: () => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const results = useApi<{ names: BillName[] }>(open ? `/bills/names?limit=40${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}` : null);
  const same = (a: BillName, b: BillName | null) => !!b && a.isWalkIn === b.isWalkIn && (a.customerId ? a.customerId === b.customerId : a.name.trim().toLowerCase() === b.name.trim().toLowerCase());
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id="bills-customer" type="button" variant="outline" role="combobox" aria-expanded={open} className={cn("w-full justify-between font-normal", !value && "text-muted-foreground")}>
          <span className="flex min-w-0 items-center gap-2">
            <UserRound className="size-4 shrink-0 opacity-60" />
            <span className="truncate">{value ? value.name : tr("All customers")}</span>
          </span>
          <ChevronsUpDown className="size-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(20rem,calc(100vw-2rem))] p-0 sm:w-[--radix-popover-trigger-width] sm:min-w-80" align="start">
        <Command shouldFilter={false}>
          <div className="relative">
            <CommandInput placeholder={tr("Name or phone on the bill…")} value={q} onValueChange={setQ} className="pe-8" />
            {q && (
              <button type="button" onClick={() => setQ("")} className="absolute end-2.5 top-1/2 mt-0.5 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={tr("Clear search")} title={tr("Clear search")}>
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <CommandList>
            {value && !q && (
              <CommandGroup>
                <CommandItem value="__all" onSelect={() => { onClear(); setOpen(false); }}>
                  <X className="opacity-60" />
                  <span className="flex-1">{tr("All customers")}</span>
                  <span className="text-xs text-muted-foreground">{tr("Clear selection")}</span>
                </CommandItem>
              </CommandGroup>
            )}
            <CommandEmpty>{tr(results.loading ? "Searching…" : "No bills under this name.")}</CommandEmpty>
            <CommandGroup heading={tr(q.trim() ? "Matching names" : "Recent names on bills")}>
              {(results.data?.names ?? []).map((n) => (
                <CommandItem key={`${n.isWalkIn ? "w" : "c"}:${n.customerId ?? n.name.toLowerCase()}`} value={`${n.customerId ?? ""}|${n.name}`} onSelect={() => { onChange(n); setOpen(false); }}>
                  <Check className={cn(same(n, value) ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{n.name}</span>
                    <span className="block text-xs text-muted-foreground">{tr(n.isWalkIn ? "Walk-in" : "Khata customer")} · {tr(`Last bill ${formatDate(n.lastDate)}`)}</span>
                  </span>
                  <span className="num shrink-0 text-xs text-muted-foreground">{tr(`${n.bills} ${n.bills === 1 ? "bill" : "bills"}`)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Ready-made orderings for the bills list; clicking a column heading still works too. */
const BILL_SORTS: SortOption[] = [
  { value: "latest", label: "Latest bill first", sort: { id: "date", desc: true } },
  { value: "oldest", label: "Oldest bill first", sort: { id: "date", desc: false } },
  { value: "amount-high", label: "Biggest bill first", sort: { id: "total", desc: true } },
  { value: "amount-low", label: "Smallest bill first", sort: { id: "total", desc: false } },
  { value: "pending-high", label: "Most pending first", sort: { id: "pending", desc: true } },
  { value: "paid-high", label: "Most paid first", sort: { id: "paid", desc: true } },
  { value: "number-high", label: "Bill no. high to low", sort: { id: "number", desc: true } },
  { value: "number-low", label: "Bill no. low to high", sort: { id: "number", desc: false } },
  { value: "customer-az", label: "Customer A to Z", sort: { id: "customer", desc: false } },
  { value: "status", label: "Payment status", sort: { id: "state", desc: false } },
];

export function BillsListView() {
  const [filter, setFilter] = useDateFilter("this_month", todayPK());
  /** One customer's bills (e.g. everything billed to Imran); null = all customers. */
  const [customer, setCustomer] = useState<BillName | null>(null);
  const range = filter.preset === "all" ? "" : `&from=${filter.range.from}&to=${filter.range.to}`;
  const state = useApi<{ bills: BillListItem[]; total: number }>(`/bills?limit=1000${range}${customer ? (customer.customerId ? `&customerId=${customer.customerId}` : `&name=${encodeURIComponent(customer.name)}`) : ""}`);
  const pickCustomer = (n: BillName) => {
    setCustomer(n);
    // Picking a customer means "show me all their bills", so widen the dates; they can narrow it again.
    setFilter(makeDateFilter("all", todayPK()));
  };
  const canBill = useCan("bills.create");
  const filters: FilterDef<BillListItem>[] = [
    { id: "state", label: "Payment", options: (["PAID", "PARTIAL", "PENDING", "CANCELLED"] as PaymentState[]).map((s) => ({ value: s, label: BILL_STATE_LABELS[s] })), predicate: (b, v) => b.paymentState === v },
    { id: "who", label: "Customer type", options: [{ value: "khata", label: "Khata customers" }, { value: "walkin", label: "Walk-in" }], predicate: (b, v) => (v === "walkin" ? b.isWalkIn : !b.isWalkIn) },
  ];
  return (
    <>
      <PageHeader
        title={tr("Bills")}
        description={tr("Every customer bill on record, with what has been paid and what is still pending.")}
        actions={
          <>
            <div className="flex w-full items-center gap-1 sm:w-64">
              <BillNamePicker value={customer} onChange={pickCustomer} onClear={() => setCustomer(null)} />
              {customer && (
                <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0" onClick={() => setCustomer(null)} aria-label={tr("Show all customers")} title={tr("Show all customers")}>
                  <X />
                </Button>
              )}
            </div>
            <DateRangePicker value={filter} onChange={setFilter} today={todayPK()} className="w-full sm:w-auto" />
            {canBill && <Button asChild size="sm" className="h-9 sm:h-8"><Link href="/bills/new"><Plus /> {tr("Record a bill")}</Link></Button>}
          </>
        }
      />
      {customer && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border/80 bg-muted/70 px-4 py-2.5 text-sm">
          <span className="label-mono">{tr("Customer")}</span>
          <span className="font-semibold">{customer.name}</span>
          <Badge variant="outline" className="font-normal">{tr(customer.isWalkIn ? "Walk-in" : "Khata customer")}</Badge>
          <span className="text-muted-foreground">{tr(customer.isWalkIn ? "All walk-in bills written to this name are shown together. Use Sort to order them." : "Only this customer's bills are shown. Use Sort to order them.")}</span>
          <span className="ms-auto flex gap-2">
            {customer.customerId && <Button asChild variant="outline" size="sm" className="h-8"><Link href={`/customers/${customer.customerId}`}><BookUser /> {tr("Open khata")}</Link></Button>}
            <Button variant="ghost" size="sm" className="h-8" onClick={() => setCustomer(null)}><X /> {tr("Show all customers")}</Button>
          </span>
        </div>
      )}
      <Loaded state={state}>
        {({ bills, total }) => {
          const live = bills.filter((b) => b.status === "POSTED");
          const pendingBills = live.filter((b) => rs(b.pending) > 0);
          return (
            <>
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label={tr("Billed")} value={<Money value={sumRs(live, (b) => b.total)} decimals={0} />} hint={tr(`${live.length} bills in this period`)} />
                <StatCard label={tr("Paid on these bills")} emphasis="success" value={<Money value={sumRs(live, (b) => b.paid)} decimals={0} />} hint={tr(`${live.filter((b) => b.paymentState === "PAID").length} fully paid`)} />
                <StatCard label={tr("Still pending")} emphasis="danger" value={<Money value={sumRs(live, (b) => b.pending)} decimals={0} />} hint={tr(`${pendingBills.length} bills not fully paid`)} featured={pendingBills.length > 0} />
                <StatCard label={tr("Cancelled")} value={bills.length - live.length} hint={tr("Kept on record, not counted")} />
              </div>
              {total > bills.length && <InfoNote className="mb-3">{tr("Showing")} {bills.length} {tr("of")} {total} {tr("bills. Narrow the date range to see the rest.")}</InfoNote>}
              <DataTable
                data={bills}
                columns={billColumns({ withCustomer: true })}
                getRowId={(b) => b.id}
                searchText={(b) => `${b.number} ${b.bookRef ?? ""} ${b.customerName}`}
                searchPlaceholder={tr("Bill no., book no. or customer…")}
                filters={customer ? filters.filter((f) => f.id !== "who") : filters}
                defaultSort={{ id: "date", desc: true }}
                sortOptions={BILL_SORTS.filter((o) => !customer || o.sort.id !== "customer")}
                rowHref={(b) => `/bills/${b.id}`}
                exportFileName="bills"
                emptyTitle={tr(customer ? "No bills for this customer in this period" : "No bills in this period")}
                emptyDescription={tr("Record bills from the bill book to see them here.")}
                emptyAction={canBill ? <Button asChild size="sm"><Link href="/bills/new"><Plus /> {tr("Record a bill")}</Link></Button> : undefined}
                footer={(r) => {
                  const posted = r.filter((b) => b.status === "POSTED");
                  return { number: <span className="text-xs">{r.length} {tr("bills")}</span>, total: <Money value={sumRs(posted, (b) => b.total)} />, paid: <Money value={sumRs(posted, (b) => b.paid)} />, pending: <Money value={sumRs(posted, (b) => b.pending)} className="font-semibold" /> };
                }}
              />
              <InfoNote className="mt-3">{tr("“Paid” is the total of the payments applied to each bill. A bill's amount never changes; payments are added on top of it.")}</InfoNote>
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
  const canEdit = useCan("bills.edit");
  const canPay = useCan("payments.create");
  if (!valid) return <NotFound entity={tr("Bill")} backHref="/bills" />;
  return (
    <Loaded state={state} entity={tr("Bill")} backHref="/bills">
      {({ bill: b }) => {
        const livePayments = b.payments.filter((p) => p.status === "POSTED");
        const cancel = async (reason: string) => {
          try {
            await api(`/bills/${b.id}/cancel`, { method: "POST", body: { reason } });
            refreshAll();
            toast.success(tr(`Bill ${b.number} cancelled`), { description: tr("It stays on record but no longer counts on the khata.") });
          } catch (e) {
            toast.error(tr("Bill not cancelled"), { description: tr(errorMessage(e)) });
          }
        };
        return (
          <>
            <PageHeader
              title={tr(`Bill ${b.number}`)}
              breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: b.number }]}
              description={<>{tr(formatDate(b.date))} · {b.isWalkIn ? b.customerName : <Link className="font-medium text-foreground hover:underline" href={`/customers/${b.customerId}`}>{tr(b.customerName)}</Link>}{b.bookRef && <> {tr("· bill book no.")} <span className="num">{tr(b.bookRef)}</span></>}</>}
              meta={<><BillStateBadge state={b.paymentState} />{b.history.length > 0 && <Badge variant="outline" className="ms-1.5">{tr("Edited")} {b.history.length}×</Badge>}</>}
              actions={
                b.status === "POSTED" && (
                  <>
                    <BillPreviewDialog bill={b} />
                    <Button asChild variant="outline" size="sm" className="h-8"><Link href={`/bills/${b.id}/print`}><Printer /> {tr("Print bill")}</Link></Button>
                    <WhatsAppBillButton bill={b} />
                    {canEdit && <Button asChild variant="outline" size="sm" className="h-8"><Link href={`/bills/${b.id}/edit`}><Pencil /> {tr("Edit bill")}</Link></Button>}
                    {!b.isWalkIn && (
                      <Button asChild variant="outline" size="sm" className="h-8"><Link href={`/customers/${b.customerId}`}><BookUser /> {tr("Open khata")}</Link></Button>
                    )}
                    {canCancel && (
                      <ConfirmationDialog
                        trigger={<Button variant="outline" size="sm" className="h-8 text-destructive"><Ban /> {tr("Cancel bill")}</Button>}
                        title={tr(`Cancel bill ${b.number}?`)}
                        description={
                          livePayments.length ? (
                            <>{tr("Payments")} {tr(livePayments.map((p) => p.number).join(", "))} {tr("are applied to this bill. Reverse them first (open each payment), then cancel the bill.")}</>
                          ) : (
                            <>{tr("The bill stays on record, marked cancelled with your reason, and")} <Money value={rs(b.total)} /> {tr("is taken off the customer's balance. This can't be undone; re-enter the bill if needed.")}</>
                          )
                        }
                        confirmLabel={tr("Cancel bill")}
                        destructive
                        requireReason
                        onConfirm={(reason) => void cancel(reason)}
                      />
                    )}
                    {canPay && !b.isWalkIn && rs(b.pending) > 0 && <RecordPaymentDialog customerId={b.customerId} billId={b.id} trigger={<Button size="sm" className="h-8"><HandCoins /> {tr("Record payment")}</Button>} />}
                  </>
                )
              }
            />
            {b.status === "CANCELLED" && <InfoNote tone="warning" className="mb-4">{tr("Cancelled")} {tr(b.cancelledAt ? formatDate(b.cancelledAt.slice(0, 10)) : "")}{tr(". Reason:")} {tr(b.cancelReason)}{tr(". This bill no longer counts on the khata or in totals.")}</InfoNote>}
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatCard label={tr("Bill amount")} value={<Money value={rs(b.total)} />} />
              <StatCard label={tr("Paid")} emphasis="success" value={<Money value={rs(b.paid)} />} hint={tr(`${livePayments.length} payment${livePayments.length === 1 ? "" : "s"}`)} />
              <StatCard label={tr("Pending")} emphasis="danger" featured={rs(b.pending) > 0} value={<Money value={rs(b.pending)} />} />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
              <SectionCard title={tr("What was billed")} contentClassName="p-0">
                <Table>
                  <TableHeader>
                    <TableRow><TableHead className="w-10">#</TableHead><TableHead>{tr("Item")}</TableHead><TableHead className="text-end">{tr("Qty")}</TableHead><TableHead className="text-end">{tr("Rate")}</TableHead><TableHead className="text-end">{tr("Amount")}</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {b.lines.map((l) => (
                      <TableRow key={l.lineNo}>
                        <TableCell className="num text-muted-foreground">{l.lineNo}</TableCell>
                        <TableCell dir="auto">{tr(l.description)}<div className="text-xs text-muted-foreground md:hidden">{tr(l.qty ? `${Number(l.qty)} ${l.unit ?? ""} × ${Number(l.rate)}` : "")}</div></TableCell>
                        <TableCell className="num whitespace-nowrap text-end">{tr(l.qty ? `${Number(l.qty)} ${l.unit ?? ""}` : "—")}</TableCell>
                        <TableCell className="num whitespace-nowrap text-end">{tr(l.rate ? Number(l.rate).toLocaleString("en-US", { maximumFractionDigits: 6 }) : "—")}</TableCell>
                        <TableCell className="text-end"><Money value={rs(l.amount)} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    {(rs(b.discount) > 0 || rs(b.charges) > 0) && <SumRow label={tr("Subtotal")} value={rs(b.subtotal)} />}
                    {rs(b.discount) > 0 && <SumRow label={tr("Discount")} value={-rs(b.discount)} />}
                    {rs(b.charges) > 0 && <SumRow label={tr("Delivery / other charges")} value={rs(b.charges)} />}
                    <SumRow label={tr("Bill total")} value={rs(b.total)} strong />
                  </TableFooter>
                </Table>
              </SectionCard>
              <div className="space-y-4">
                <SectionCard title={tr("Payments against this bill")}>
                  {b.payments.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{tr("No payment yet.")}</p>
                  ) : (
                    <ul className="divide-y text-sm">
                      {b.payments.map((p) => (
                        <li key={`${p.paymentId}-${p.amount}`} className="flex items-center justify-between gap-2 py-2">
                          <span>
                            <Link className="num text-primary hover:underline" href={`/sales/payments/${p.paymentId}`}>{tr(p.number)}</Link>
                            <span className="text-xs text-muted-foreground"> · {tr(formatDate(p.date))}{p.status === "REVERSED" && " · reversed"}</span>
                          </span>
                          <Money value={rs(p.amount)} className={p.status === "REVERSED" ? "text-muted-foreground line-through" : "text-success"} />
                        </li>
                      ))}
                    </ul>
                  )}
                </SectionCard>
                {b.history.length > 0 && <BillHistoryCard history={b.history} />}
                <AttachmentsCard entityType="sales_invoice" entityId={b.id} />
                <SectionCard title={tr("Record")}>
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
      <TableCell colSpan={2} className={strong ? "font-semibold" : "text-muted-foreground"}>{tr(label)}</TableCell>
      <TableCell colSpan={2} />
      <TableCell className="text-end"><Money value={value} className={strong ? "font-semibold" : undefined} /></TableCell>
    </TableRow>
  );
}

/* ------------------------------------------------------------------ record a bill */

interface LineDraft {
  /** Set when the line was picked from the item list; typing a different description clears it */
  productId?: string;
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

/** Column layout of a bill line when the items card is at least 42rem wide (#, description, qty, unit, rate, amount, remove). */
const LINE_GRID = "@2xl:grid-cols-[2rem_minmax(0,1fr)_5.5rem_4.5rem_6.5rem_8rem_2.5rem]";

/** The bill's item lines: description, quantity × rate or a lump amount. Shared by "record" and "edit". */
function BillItemsCard({ lines, setLines }: { lines: LineDraft[]; setLines: React.Dispatch<React.SetStateAction<LineDraft[]>> }) {
  const setLine = (i: number, patch: Partial<LineDraft>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const products = useApi<{ products: Product[] }>("/products").data?.products ?? [];
  return (
    <SectionCard title={tr("Items")} description={tr("Start typing to pick an item from your list (its rate fills in), or type anything else. Enter quantity and rate, or leave them empty and type the amount. Urdu is fine.")} contentClassName="p-0">
      {/* One set of inputs: a table row when the card is wide enough, a small stacked card otherwise (phones, and laptops where the card shares the row). */}
      <div role="table" aria-label={tr("Bill items")} className="@container text-sm">
        <div role="row" className={`hidden gap-x-3 border-b px-4 py-2.5 text-xs font-medium text-muted-foreground @2xl:grid ${LINE_GRID}`}>
          <span role="columnheader">#</span>
          <span role="columnheader">{tr("Description")}</span>
          <span role="columnheader" className="text-end">{tr("Qty")}</span>
          <span role="columnheader">{tr("Unit")}</span>
          <span role="columnheader" className="text-end">{tr("Rate")}</span>
          <span role="columnheader" className="text-end">{tr("Amount")}</span>
          <span role="columnheader"><span className="sr-only">{tr("Remove")}</span></span>
        </div>
        {lines.map((l, i) => {
          const a = linePaisa(l);
          const computed = !!(l.qty && l.rate);
          return (
            <div role="row" key={i} className={`grid grid-cols-3 items-end gap-x-2 gap-y-2.5 border-b px-3 py-3 sm:px-4 @2xl:items-center @2xl:gap-x-3 @2xl:py-2 ${LINE_GRID}`}>
              <span role="cell" className="num hidden self-center text-muted-foreground @2xl:inline">{i + 1}</span>
              <div role="cell" className="col-span-3 flex min-w-0 items-center gap-2 @2xl:col-span-1 @2xl:block">
                <span className="num w-5 shrink-0 text-xs text-muted-foreground @2xl:hidden">{i + 1}.</span>
                <div className="min-w-0 flex-1">
                  <ItemInput index={i} line={l} products={products} onChange={(patch) => setLine(i, patch)} />
                </div>
                {lines.length > 1 && (
                  <Button type="button" variant="ghost" size="icon-sm" className="size-9 shrink-0 @2xl:hidden" aria-label={tr(`Remove line ${i + 1}`)} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button>
                )}
              </div>
              <label role="cell" className="min-w-0">
                <span className="mb-1 block text-[11px] font-medium text-muted-foreground @2xl:hidden">{tr("Qty")}</span>
                <Input aria-label={tr(`Line ${i + 1} quantity`)} inputMode="decimal" className="num h-10 text-end @2xl:h-8" value={l.qty} onChange={(e) => QTY.test(e.target.value) && setLine(i, { qty: e.target.value })} />
              </label>
              <label role="cell" className="min-w-0">
                <span className="mb-1 block text-[11px] font-medium text-muted-foreground @2xl:hidden">{tr("Unit")}</span>
                <UnitInput index={i} line={l} products={products} onChange={(unit) => setLine(i, { unit })} />
              </label>
              <label role="cell" className="min-w-0">
                <span className="mb-1 block text-[11px] font-medium text-muted-foreground @2xl:hidden">{tr("Rate")}</span>
                <Input aria-label={tr(`Line ${i + 1} rate`)} inputMode="decimal" className="num h-10 text-end @2xl:h-8" value={l.rate} onChange={(e) => RATE.test(e.target.value) && setLine(i, { rate: e.target.value })} />
              </label>
              <div role="cell" className="col-span-3 flex min-w-0 items-center justify-between gap-2 @2xl:col-span-1 @2xl:justify-end">
                <span className="text-[11px] font-medium text-muted-foreground @2xl:hidden">{tr("Amount")}</span>
                {computed ? (
                  a === null ? <span className="text-xs text-destructive">{tr("Check qty/rate")}</span> : <Money value={fromPaisa(a)} className="font-semibold @2xl:font-normal" />
                ) : (
                  <NumberInput aria-label={tr(`Line ${i + 1} amount`)} className="h-10 max-w-44 text-end @2xl:h-8 @2xl:max-w-none" value={l.lump} onValueChange={(n) => setLine(i, { lump: n })} disabled={!!(l.qty || l.rate)} />
                )}
              </div>
              <div role="cell" className="hidden justify-end @2xl:flex">
                {lines.length > 1 && <Button type="button" variant="ghost" size="icon-sm" aria-label={tr(`Remove line ${i + 1}`)} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="border-t px-4 py-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setLines((ls) => [...ls, emptyLine()])} disabled={lines.length >= 100}><Plus /> {tr("Add line")}</Button>
      </div>
    </SectionCard>
  );
}

/**
 * Description box that suggests items from the shop's list. Picking one fills the unit and today's rate.
 * The list is drawn on top of the page (not inside the items table, which scrolls sideways),
 * so it is never cut off and scrolls on its own.
 */
function ItemInput({ index, line, products, onChange }: { index: number; line: LineDraft; products: Product[]; onChange: (patch: Partial<LineDraft>) => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const q = line.description.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const matches = open
    ? products
        .filter((p) => {
          const hay = `${productLabel(p)} ${p.nameUr ?? ""}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        })
        .slice(0, 60)
    : [];
  const showing = matches.length > 0;

  // Place the list under the box (or above it when there's no room below), and follow page scrolling.
  useLayoutEffect(() => {
    if (!showing) return;
    const place = () => {
      const r = inputRef.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const width = Math.min(Math.max(r.width, 380), window.innerWidth - 16);
      const left = Math.min(r.left, window.innerWidth - width - 8);
      if (below >= 220 || below >= above) setBox({ left, width, top: r.bottom + 4, maxHeight: Math.min(320, below) });
      else setBox({ left, width, bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(320, above) });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [showing]);

  // Keep the highlighted item visible while using the arrow keys.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (p: Product) => {
    onChange({ productId: p.id, description: productLabel(p), unit: p.unit, rate: p.rate === null ? line.rate : String(Number(p.rate)), lump: 0 });
    setOpen(false);
  };
  const listId = `line-${index}-items`;
  return (
    <>
      <Input
        ref={inputRef}
        aria-label={tr(`Line ${index + 1} description`)}
        role="combobox"
        aria-expanded={showing}
        aria-controls={listId}
        aria-autocomplete="list"
        dir="auto"
        value={line.description}
        title={tr(line.productId ? "Picked from your item list" : undefined)}
        className="h-10 @2xl:h-8"
        placeholder={tr(index === 0 ? "Type item, e.g. angle 2" : undefined)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          onChange({ description: e.target.value, productId: undefined });
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (!matches.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % matches.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a - 1 + matches.length) % matches.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(matches[Math.min(active, matches.length - 1)]!);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {showing &&
        box &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            className="fixed z-50 overflow-y-auto overscroll-contain rounded-lg border bg-popover p-1 text-sm shadow-lg"
            style={{ left: box.left, width: box.width, top: box.top, bottom: box.bottom, maxHeight: box.maxHeight }}
            // Clicking the scrollbar must not take focus from the box (which would close the list).
            onMouseDown={(e) => e.preventDefault()}
          >
            {matches.map((p, j) => (
              <li
                key={p.id}
                data-index={j}
                role="option"
                aria-selected={j === active}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-1.5 ${j === active ? "bg-accent" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(p);
                }}
                onMouseEnter={() => setActive(j)}
              >
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate">{tr(productLabel(p))}</span>
                  {p.nameUr && <span dir="rtl" className="shrink-0 text-xs text-muted-foreground">{tr(p.nameUr)}</span>}
                </span>
                <span className="num shrink-0 text-xs text-muted-foreground">{tr(p.rate === null ? "no rate set" : `Rs ${Number(p.rate).toLocaleString("en-US")}/${p.unit}`)}</span>
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}

/** Validation and request lines shared by the record and edit forms. */
function checkLines(lines: LineDraft[], discount: number) {
  const filled = lines.filter((l) => l.description.trim() || l.qty || l.rate || l.lump);
  const amounts = filled.map(linePaisa);
  const subtotal = amounts.reduce<number>((s, a) => s + (a ?? 0), 0);
  const problems: string[] = [];
  if (filled.length === 0) problems.push("Add at least one line");
  filled.forEach((l, i) => {
    if (!l.description.trim()) problems.push(`Line ${i + 1}: describe the item`);
    if (amounts[i] === null) problems.push(`Line ${i + 1}: enter both quantity and rate, or only an amount`);
    else if ((amounts[i] ?? 0) <= 0) problems.push(`Line ${i + 1}: the amount must be more than zero`);
  });
  if (Math.round(discount * 100) > subtotal) problems.push("The discount is more than the bill");
  return { filled, subtotal, problems };
}

function lineBody(l: LineDraft) {
  const q = l.qty.replace(/\.$/, "");
  const r = l.rate.replace(/\.$/, "");
  const base = { productId: l.productId, description: l.description.trim(), unit: l.unit.trim() || undefined };
  return q && r ? { ...base, qty: q, rate: r } : { ...base, amount: toAmount(l.lump) };
}

/** Enter a bill written in the shop's bill book, line by line, with any money taken at the counter. */
export function NewBillView() {
  const params = useSearchParams();
  // Each save starts a fresh, empty form (new state and a new idempotency key) by remounting it.
  const [round, setRound] = useState(0);
  return <NewBillForm key={round} presetCustomer={round === 0 ? params.get("customer") : null} onSaved={() => { setRound((r) => r + 1); window.scrollTo({ top: 0 }); }} />;
}

function NewBillForm({ presetCustomer, onSaved }: { presetCustomer: string | null; onSaved: () => void }) {
  const router = useRouter();
  const initialCustomer = presetCustomer;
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

  const checked = checkLines(lines, discount);
  const { filled, subtotal } = checked;
  const total = subtotal - Math.round(discount * 100) + Math.round(charges * 100);
  const walkIn = !customerId;
  const paying = walkIn || paidNow;
  const payPaisa = walkIn ? total : Math.round((payAmount ?? fromPaisa(total)) * 100);

  const problems = [...checked.problems];
  if (total <= 0 && filled.length) problems.push("The bill total must be more than zero");
  if (paying && accountOptions.length === 0) problems.push(`No account is set up for ${METHOD_LABELS[payMethod]}. Add one on the Cash & Bank Accounts page (/money-accounts).`);
  if (paying && payPaisa > total) problems.push("The amount paid is more than the bill");

  const save = async () => {
    if (problems.length) return;
    setBusy(true);
    setError(null);
    const body = {
      customerId: customerId ?? undefined,
      walkInName: walkIn ? walkInName.trim() || undefined : undefined,
      date,
      bookRef: bookRef.trim() || undefined,
      lines: filled.map(lineBody),
      discount: discount ? toAmount(discount) : undefined,
      charges: charges ? toAmount(charges) : undefined,
      notes: notes.trim() || undefined,
      paidNow: paying && payPaisa > 0 ? [{ method: payMethod, accountId: payAccount || accountOptions[0]!.id, amount: toAmount(fromPaisa(payPaisa)) }] : undefined,
    };
    try {
      const r = await api<{ bill: Bill }>("/bills", { method: "POST", body, idempotencyKey: key });
      refreshAll();
      toast.success(tr(`Bill ${r.bill.number} recorded`), {
        description: `${r.bill.customerName}: Rs ${rs(r.bill.total).toLocaleString("en-US")} · ${BILL_STATE_LABELS[r.bill.paymentState]}. The form is cleared for the next bill.`,
        action: { label: "Print / WhatsApp", onClick: () => router.push(`/bills/${r.bill.id}/print`) },
        cancel: { label: "View bill", onClick: () => router.push(`/bills/${r.bill.id}`) },
        duration: 12000,
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={tr("New Bill")} breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: "New bill" }]} description={tr("Copy a bill from the bill book into the record. A saved bill can be corrected later; every change is kept in its history.")} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
        className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]"
      >
        <div className="space-y-4">
          <SectionCard title={tr("Bill")}>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_170px_150px]">
              <Field label={tr("Customer")} htmlFor="bill-customer" hint={tr(walkIn ? "Walk-in bills must be paid in full. Choose a customer to put it on their khata." : undefined)}>
                <CustomerPicker id="bill-customer" value={customerId} label={tr(label)} allowWalkIn onChange={(id, l) => { setCustomerId(id); setCustomerLabel(l); }} />
              </Field>
              <Field label={tr("Bill date")} htmlFor="bill-date" required>
                <Input id="bill-date" type="date" max={todayPK()} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label={tr("Bill book no.")} htmlFor="bill-book" hint={tr("Number printed on the paper bill")}>
                <Input id="bill-book" value={bookRef} onChange={(e) => setBookRef(e.target.value)} />
              </Field>
              {walkIn && (
                <Field label={tr("Name on the bill")} htmlFor="bill-walkin" className="md:col-span-3" hint={tr("Optional")}>
                  <Input id="bill-walkin" value={walkInName} onChange={(e) => setWalkInName(e.target.value)} />
                </Field>
              )}
            </div>
          </SectionCard>

          <BillItemsCard lines={lines} setLines={setLines} />
          <SectionCard title={tr("Notes")}>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} aria-label={tr("Notes")} placeholder={tr("Optional, e.g. vehicle number or delivery address")} />
          </SectionCard>
        </div>

        <div className="space-y-4 xl:sticky xl:top-20">
          <SectionCard title={tr("Total")}>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">{tr("Items")}</span><Money value={fromPaisa(subtotal)} /></div>
              <Field label={tr("Discount (Rs)")} htmlFor="bill-disc"><NumberInput id="bill-disc" value={discount} onValueChange={setDiscount} /></Field>
              <Field label={tr("Delivery / cutting / other charges (Rs)")} htmlFor="bill-chg"><NumberInput id="bill-chg" value={charges} onValueChange={setCharges} /></Field>
              <div className="flex justify-between border-t pt-3 text-base font-semibold"><span>{tr("Bill total")}</span><Money value={fromPaisa(total)} /></div>
            </div>
          </SectionCard>
          <SectionCard title={tr("Paid at the counter")}>
            <div className="space-y-3">
              {walkIn ? (
                <p className="text-sm text-muted-foreground">{tr("A walk-in bill is paid in full:")} <strong><Money value={fromPaisa(Math.max(total, 0))} /></strong>.</p>
              ) : (
                <label className="flex items-center justify-between gap-2 text-sm">
                  <span>{tr("Customer paid something now")}</span>
                  <Switch checked={paidNow} onCheckedChange={setPaidNow} />
                </label>
              )}
              {paying && (
                <>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Field label={tr("Paid by")} htmlFor="bill-pm">
                      <Select value={payMethod} onValueChange={(m) => { setPayMethod(m as PaymentMethod); setPayAccount(""); }}>
                        <SelectTrigger id="bill-pm" className="w-full"><SelectValue /></SelectTrigger>
                        <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{tr(METHOD_LABELS[m])}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                    <Field label={tr("Into")} htmlFor="bill-pa">
                      <Select value={payAccount || accountOptions[0]?.id || ""} onValueChange={setPayAccount} disabled={accountOptions.length === 0}>
                        <SelectTrigger id="bill-pa" className="w-full"><SelectValue placeholder={tr("None set up")} /></SelectTrigger>
                        <SelectContent>{accountOptions.map((a) => <SelectItem key={a.id} value={a.id}>{tr(a.name)}</SelectItem>)}</SelectContent>
                      </Select>
                    </Field>
                  </div>
                  {!walkIn && (
                    <Field label={tr("Amount paid now (Rs)")} htmlFor="bill-pamt" hint={tr(payAmount === null ? "Full bill. Change it for a part-payment." : undefined)}>
                      <NumberInput id="bill-pamt" value={payAmount ?? fromPaisa(Math.max(total, 0))} onValueChange={setPayAmount} />
                    </Field>
                  )}
                  {!walkIn && total > 0 && (
                    <p className="text-sm">
                      {payPaisa >= total ? <>{tr("Bill will show as")} <strong>{tr("Paid")}</strong>.</> : <><Money value={fromPaisa(total - payPaisa)} className="font-semibold text-destructive" /> {tr("goes on the khata as pending.")}</>}
                    </p>
                  )}
                </>
              )}
              {!walkIn && !paidNow && total > 0 && <p className="text-sm text-muted-foreground">{tr("The full")} <Money value={fromPaisa(total)} /> {tr("goes on the khata as pending.")}</p>}
            </div>
          </SectionCard>
          {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
          {problems.length > 0 && filled.length > 0 && <p className="text-xs text-muted-foreground">{tr(problems[0])}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={busy || problems.length > 0}><FileText /> {tr("Save bill")}</Button>
            <Button type="button" variant="outline" asChild><Link href="/bills">{tr("Cancel")}</Link></Button>
          </div>
        </div>
      </form>
    </>
  );
}

/* ------------------------------------------------------------------ bill history and editing */

function versionSummary(v: BillRevision["before"]) {
  return `Rs ${rs(v.total).toLocaleString("en-US")} · ${formatDate(v.date)} · ${v.lines.length} line${v.lines.length === 1 ? "" : "s"}${v.bookRef ? ` · book no. ${v.bookRef}` : ""}`;
}

/** Every change made to a bill: who, when, why, and what it was before and after. */
function BillHistoryCard({ history }: { history: BillRevision[] }) {
  return (
    <SectionCard title={tr("Change history")} description={tr("Every edit is kept. The khata shows the old amount taken out and the corrected amount added.")}>
      <ol className="space-y-3 text-sm">
        {history.map((h) => (
          <li key={h.revision} className="rounded-lg border p-3">
            <div className="mb-1 flex items-center gap-1.5 font-medium"><History className="size-3.5 text-muted-foreground" /> {tr("Edit")} {h.revision - 1}</div>
            <div className="text-xs text-muted-foreground">{tr(new Date(h.editedAt).toLocaleString("en-GB", { timeZone: "Asia/Karachi" }))} · {tr(h.editedBy)}</div>
            <div className="mt-1">{tr("Reason:")} {tr(h.reason)}</div>
            <div className="mt-2 grid gap-1 text-xs">
              <div><span className="text-muted-foreground">{tr("Before:")} </span>{tr(versionSummary(h.before))}</div>
              <div><span className="text-muted-foreground">{tr("After:")} </span>{tr(versionSummary(h.after))}</div>
            </div>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}

function draftFromBill(b: Bill): LineDraft[] {
  return b.lines.map((l) => ({
    productId: l.productId ?? undefined,
    description: l.description,
    qty: l.qty === null ? "" : String(Number(l.qty)),
    unit: l.unit ?? "",
    rate: l.rate === null ? "" : String(Number(l.rate)),
    lump: l.qty === null ? rs(l.amount) : 0,
  }));
}

/** Correct a saved bill. The customer stays the same; the old version is kept in the bill's history. */
export function EditBillView({ id }: { id: string }) {
  const valid = isRecordId(id);
  const state = useApi<{ bill: Bill }>(valid ? `/bills/${id}` : null);
  const canEdit = useCan("bills.edit");
  if (!valid) return <NotFound entity={tr("Bill")} backHref="/bills" />;
  return (
    <Loaded state={state} entity={tr("Bill")} backHref="/bills">
      {({ bill }) =>
        !canEdit ? (
          <InfoNote tone="warning">{tr("Your account can't edit bills. Ask the owner.")}</InfoNote>
        ) : bill.status !== "POSTED" ? (
          <InfoNote tone="warning">{tr("Bill")} {tr(bill.number)} {tr("is cancelled and can't be edited.")}</InfoNote>
        ) : (
          <EditBillForm key={`${bill.id}-${bill.revision}`} bill={bill} />
        )
      }
    </Loaded>
  );
}

function EditBillForm({ bill: b }: { bill: Bill }) {
  const router = useRouter();
  const [date, setDate] = useState(b.date);
  const [bookRef, setBookRef] = useState(b.bookRef ?? "");
  const [walkInName, setWalkInName] = useState(b.isWalkIn ? b.customerName : "");
  const [lines, setLines] = useState<LineDraft[]>(() => draftFromBill(b));
  const [discount, setDiscount] = useState(rs(b.discount));
  const [charges, setCharges] = useState(rs(b.charges));
  const [notes, setNotes] = useState(b.notes ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const checked = checkLines(lines, discount);
  const total = checked.subtotal - Math.round(discount * 100) + Math.round(charges * 100);
  const paid = Math.round(rs(b.paid) * 100);
  const problems = [...checked.problems];
  if (total <= 0 && checked.filled.length) problems.push("The bill total must be more than zero");
  if (total < paid) problems.push(`Rs ${fromPaisa(paid).toLocaleString("en-US")} is already paid on this bill, so the total can't be less than that`);
  if (b.isWalkIn && total !== paid) problems.push(`A walk-in bill must stay fully paid: the total must be Rs ${fromPaisa(paid).toLocaleString("en-US")}`);
  if (reason.trim().length < 3) problems.push("Say why the bill is being changed");

  const save = async () => {
    if (problems.length) return;
    setBusy(true);
    setError(null);
    try {
      await api<{ bill: Bill }>(`/bills/${b.id}/edit`, {
        method: "POST",
        body: {
          revision: b.revision,
          date,
          bookRef: bookRef.trim() || null,
          walkInName: b.isWalkIn ? walkInName.trim() || undefined : undefined,
          lines: checked.filled.map(lineBody),
          discount: discount ? toAmount(discount) : undefined,
          charges: charges ? toAmount(charges) : undefined,
          notes: notes.trim() || null,
          reason: reason.trim(),
        },
      });
      refreshAll();
      toast.success(tr(`Bill ${b.number} updated`), { description: `Now Rs ${fromPaisa(total).toLocaleString("en-US")}. The old version is kept in the bill's history.` });
      router.push(`/bills/${b.id}`);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  const diff = total - Math.round(rs(b.total) * 100);
  return (
    <>
      <PageHeader
        title={tr(`Edit bill ${b.number}`)}
        breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: b.number, href: `/bills/${b.id}` }, { label: "Edit" }]}
        description={<>{tr("Customer:")} <span className="font-medium text-foreground">{tr(b.customerName)}</span>{tr(". The customer can't be changed here; to move a bill to another customer, cancel it and record it again.")}</>}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
        className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]"
      >
        <div className="space-y-4">
          <SectionCard title={tr("Bill")}>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <Field label={tr("Bill date")} htmlFor="edit-date" required>
                <Input id="edit-date" type="date" max={todayPK()} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label={tr("Bill book no.")} htmlFor="edit-book">
                <Input id="edit-book" value={bookRef} onChange={(e) => setBookRef(e.target.value)} />
              </Field>
              {b.isWalkIn && (
                <Field label={tr("Name on the bill")} htmlFor="edit-walkin" className="md:col-span-2">
                  <Input id="edit-walkin" value={walkInName} onChange={(e) => setWalkInName(e.target.value)} />
                </Field>
              )}
            </div>
          </SectionCard>
          <BillItemsCard lines={lines} setLines={setLines} />
          <SectionCard title={tr("Notes")}>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} aria-label={tr("Notes")} />
          </SectionCard>
        </div>

        <div className="space-y-4 xl:sticky xl:top-20">
          <SectionCard title={tr("Total")}>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">{tr("Items")}</span><Money value={fromPaisa(checked.subtotal)} /></div>
              <Field label={tr("Discount (Rs)")} htmlFor="edit-disc"><NumberInput id="edit-disc" value={discount} onValueChange={setDiscount} /></Field>
              <Field label={tr("Delivery / cutting / other charges (Rs)")} htmlFor="edit-chg"><NumberInput id="edit-chg" value={charges} onValueChange={setCharges} /></Field>
              <div className="flex justify-between border-t pt-3 text-base font-semibold"><span>{tr("New bill total")}</span><Money value={fromPaisa(total)} /></div>
              <div className="flex justify-between text-muted-foreground"><span>{tr("Was")}</span><Money value={rs(b.total)} /></div>
              {diff !== 0 && (
                <p className="text-sm">
                  {tr("The customer's khata goes")} {tr(diff > 0 ? "up" : "down")} {tr("by")} <Money value={fromPaisa(Math.abs(diff))} className="font-semibold" />.
                </p>
              )}
              {paid > 0 && <p className="text-xs text-muted-foreground">{tr("Already paid on this bill:")} <Money value={fromPaisa(paid)} />{tr(". Those payments stay on it.")}</p>}
            </div>
          </SectionCard>
          <SectionCard title={tr("Why are you changing it?")}>
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} aria-label={tr("Reason for the change")} placeholder={tr("e.g. rate written wrong, item missed")} />
            <p className="mt-2 text-xs text-muted-foreground">{tr("Saved with the change, along with your name and the time.")}</p>
          </SectionCard>
          {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
          {problems.length > 0 && <p className="text-xs text-muted-foreground">{tr(problems[0])}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={busy || problems.length > 0}><FileText /> {tr("Save changes")}</Button>
            <Button type="button" variant="outline" asChild><Link href={`/bills/${b.id}`}>{tr("Cancel")}</Link></Button>
          </div>
        </div>
      </form>
    </>
  );
}

/** Shows the bill as it will look on the shop's bill page, without leaving the bill. */
function BillPreviewDialog({ bill }: { bill: Bill }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8"><Eye /> {tr("Preview bill")}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>{tr("Bill")} {tr(bill.number)}</DialogTitle>
          <DialogDescription>{tr("How it looks on your shop's bill page. Line positions are estimates until a blank page is measured.")}</DialogDescription>
        </DialogHeader>
        <div className="overflow-x-auto rounded-lg bg-muted/40 p-3">
          <BillPaper bill={bill} />
        </div>
        <div className="flex justify-end">
          <Button asChild size="sm"><Link href={`/bills/${bill.id}/print`}><Printer /> {tr("Print")}</Link></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Unit box. Clicking in selects the current unit, so typing replaces it instead of mixing
 * with it ("kg" + typing "2" no longer gives "k2g"). Left empty on a line picked from the
 * item list, it goes back to that item's unit.
 */
function UnitInput({ index, line, products, onChange }: { index: number; line: LineDraft; products: Product[] | undefined; onChange: (unit: string) => void }) {
  const itemUnit = line.productId ? products?.find((p) => p.id === line.productId)?.unit : undefined;
  return (
    <Input
      aria-label={tr(`Line ${index + 1} unit`)}
      className="h-10 @2xl:h-8"
      placeholder={tr(itemUnit ?? "pcs")}
      value={line.unit}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        if (!e.target.value.trim() && itemUnit) onChange(itemUnit);
      }}
    />
  );
}
