"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileText, HandCoins, Pencil, Plus, Scale } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { DetailList, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import { rs, sumRs, toAmount } from "@/lib/api/money";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import type { BillListItem, Customer, CustomerListItem, Khata, KhataEntry, PartyType, PaymentListItem } from "@/lib/api/types";
import { formatDate } from "@/lib/domain/format";
import { Loaded, NotFound, PARTY_LABELS, displayPhone, isRecordId, todayPK } from "./common";
import { billColumns } from "./bills";
import { paymentColumns, RecordPaymentDialog } from "./payments";

/* ------------------------------------------------------------------ list */

export function CustomersListView() {
  const state = useApi<{ customers: CustomerListItem[]; total: number }>("/customers?limit=1000&includeInactive=true");
  const canManage = useCan("customers.manage");
  return (
    <>
      <PageHeader
        title="Customer Khata"
        description="Every customer's account: what we billed, what they paid and what they still owe. Open a customer to see their full khata."
        actions={
          canManage && (
            <Button asChild size="sm" className="h-8">
              <Link href="/customers/new"><Plus /> Add customer</Link>
            </Button>
          )
        }
      />
      <Loaded state={state}>
        {({ customers, total }) => {
          const owing = customers.filter((c) => rs(c.balance) > 0);
          const advance = customers.filter((c) => rs(c.balance) < 0);
          const overLimit = customers.filter((c) => rs(c.creditLimit) > 0 && rs(c.balance) > rs(c.creditLimit));
          const columns: Column<CustomerListItem>[] = [
            {
              id: "name",
              header: "Customer",
              cell: (c) => (
                <div>
                  <div className="font-medium">{c.businessName || c.name}</div>
                  <div className="text-xs text-muted-foreground">{c.code}{c.businessName ? ` · ${c.name}` : ""}</div>
                </div>
              ),
              sortValue: (c) => c.businessName || c.name,
            },
            { id: "phone", header: "Phone", cell: (c) => <span className="num text-xs">{displayPhone(c.phone)}</span>, sortValue: (c) => c.phone ?? "", hideBelow: "xl" },
            { id: "city", header: "City", cell: (c) => c.city ?? "—", sortValue: (c) => c.city ?? "", hideBelow: "xl" },
            { id: "billed", header: "Total billed", cell: (c) => <Money value={rs(c.billed)} decimals={0} hideZero />, sortValue: (c) => rs(c.billed), align: "right" },
            { id: "received", header: "Received", cell: (c) => <Money value={rs(c.received)} decimals={0} hideZero className="text-success" />, sortValue: (c) => rs(c.received), align: "right" },
            { id: "limit", header: "Credit limit", cell: (c) => <Money value={rs(c.creditLimit)} decimals={0} hideZero />, sortValue: (c) => rs(c.creditLimit), align: "right" },
            { id: "balance", header: "Balance due", cell: (c) => <Balance value={rs(c.balance)} />, sortValue: (c) => rs(c.balance), align: "right" },
            { id: "last", header: "Last activity", cell: (c) => <span className="text-xs">{formatDate(c.lastActivity)}</span>, sortValue: (c) => c.lastActivity ?? "", hideBelow: "xl" },
            { id: "status", header: "Status", cell: (c) => <StatusBadge status={c.isActive ? "ACTIVE" : "INACTIVE"} />, sortValue: (c) => (c.isActive ? 1 : 0) },
          ];
          const filters: FilterDef<CustomerListItem>[] = [
            { id: "type", label: "Type", options: (Object.keys(PARTY_LABELS) as PartyType[]).map((t) => ({ value: t, label: PARTY_LABELS[t] })), predicate: (c, v) => c.partyType === v },
            { id: "balance", label: "Balance", options: [{ value: "owes", label: "Owes us" }, { value: "advance", label: "Has advance" }, { value: "clear", label: "Settled" }, { value: "over", label: "Over credit limit" }], predicate: (c, v) => (v === "owes" ? rs(c.balance) > 0 : v === "advance" ? rs(c.balance) < 0 : v === "clear" ? rs(c.balance) === 0 : rs(c.creditLimit) > 0 && rs(c.balance) > rs(c.creditLimit)) },
            { id: "status", label: "Status", options: [{ value: "1", label: "Active" }, { value: "0", label: "Inactive" }], predicate: (c, v) => (c.isActive ? "1" : "0") === v },
          ];
          return (
            <>
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Customers" value={customers.length} hint={`${customers.filter((c) => c.isActive).length} active`} />
                <StatCard label="They owe us" emphasis="danger" value={<Money value={sumRs(owing, (c) => c.balance)} decimals={0} />} hint={`${owing.length} customers`} href="/customers/outstanding" />
                <StatCard label="Advances we hold" emphasis="success" value={<Money value={-sumRs(advance, (c) => c.balance)} decimals={0} />} hint={`${advance.length} customers paid ahead`} />
                <StatCard label="Over credit limit" value={overLimit.length} hint="Customers above their limit" />
              </div>
              {total > customers.length && <InfoNote className="mb-3">Showing the first {customers.length} of {total} customers. Use search in the header to find others.</InfoNote>}
              <DataTable
                data={customers}
                columns={columns}
                getRowId={(c) => c.id}
                searchText={(c) => `${c.businessName ?? ""} ${c.name} ${c.phone ?? ""} ${displayPhone(c.phone)} ${c.code} ${c.city ?? ""}`}
                searchPlaceholder="Search name, phone, code or city…"
                filters={filters}
                defaultSort={{ id: "balance", desc: true }}
                rowHref={(c) => `/customers/${c.id}`}
                exportFileName="customers"
                emptyTitle="No customers yet"
                emptyDescription="Add your khata customers to start recording their bills and payments."
                emptyAction={canManage ? <Button asChild size="sm"><Link href="/customers/new"><Plus /> Add customer</Link></Button> : undefined}
                footer={(rows) => ({
                  name: <span className="text-xs">{rows.length} customers</span>,
                  billed: <Money value={sumRs(rows, (c) => c.billed)} decimals={0} />,
                  received: <Money value={sumRs(rows, (c) => c.received)} decimals={0} />,
                  balance: <Money value={sumRs(rows, (c) => c.balance)} className="font-semibold" />,
                })}
              />
            </>
          );
        }}
      </Loaded>
    </>
  );
}

function Balance({ value }: { value: number }) {
  return (
    <div>
      <Money value={value} className={value > 0 ? "font-semibold text-destructive" : value < 0 ? "font-medium text-success" : "text-muted-foreground"} />
      {value < 0 && <div className="text-[11px] text-success">advance</div>}
    </div>
  );
}


/* ------------------------------------------------------------------ outstanding */

export function CustomerOutstandingView() {
  const state = useApi<{ customers: CustomerListItem[] }>("/customers?balance=owes&limit=1000");
  return (
    <>
      <PageHeader title="Who Owes Us" breadcrumbs={[{ label: "Customer Khata", href: "/customers" }, { label: "Who owes us" }]} description="Customers with a balance due, largest first. Open a customer to see which bills are still pending." />
      <Loaded state={state}>
        {({ customers }) => {
          const total = sumRs(customers, (c) => c.balance);
          const columns: Column<CustomerListItem>[] = [
            { id: "name", header: "Customer", cell: (c) => <div><div className="font-medium">{c.businessName || c.name}</div><div className="text-xs text-muted-foreground">{c.code}</div></div>, sortValue: (c) => c.businessName || c.name },
            { id: "phone", header: "Phone", cell: (c) => <span className="num text-xs">{displayPhone(c.phone)}</span>, hideBelow: "xl" },
            { id: "last", header: "Last activity", cell: (c) => <span className="text-xs">{formatDate(c.lastActivity)}</span>, sortValue: (c) => c.lastActivity ?? "", hideBelow: "lg" },
            { id: "balance", header: "Balance due", cell: (c) => <Money value={rs(c.balance)} className="font-semibold text-destructive" />, sortValue: (c) => rs(c.balance), align: "right" },
            { id: "share", header: "Share", cell: (c) => <span className="num text-xs text-muted-foreground">{total ? ((rs(c.balance) / total) * 100).toFixed(1) : "0"}%</span>, align: "right", hideBelow: "md" },
            { id: "act", header: "", cell: (c) => <RecordPaymentDialog customerId={c.id} trigger={<Button size="sm" variant="outline" className="h-7"><HandCoins /> Receive</Button>} />, align: "right" },
          ];
          return (
            <>
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <StatCard label="Total due from customers" emphasis="danger" value={<Money value={total} decimals={0} />} hint={`${customers.length} customers`} featured={total > 0} />
                <StatCard label="Largest balance" value={<Money value={customers.length ? Math.max(...customers.map((c) => rs(c.balance))) : 0} decimals={0} />} hint={customers[0] ? customers[0].businessName || customers[0].name : "—"} />
              </div>
              <InfoNote className="mb-4">Advances (customers who paid ahead) are not listed here. Ageing by 30/60/90 days will come with the reports module.</InfoNote>
              <DataTable data={customers} columns={columns} getRowId={(c) => c.id} searchText={(c) => `${c.businessName ?? ""} ${c.name} ${c.code} ${displayPhone(c.phone)}`} defaultSort={{ id: "balance", desc: true }} rowHref={(c) => `/customers/${c.id}`} exportFileName="who-owes-us" emptyTitle="Nobody owes us anything" />
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/* ------------------------------------------------------------------ add / edit */

const TYPES = Object.keys(PARTY_LABELS) as PartyType[];

interface FormState {
  businessName: string;
  name: string;
  phone: string;
  city: string;
  address: string;
  partyType: PartyType;
  cnic: string;
  ntn: string;
  creditLimit: number;
  paymentTermsDays: number;
  notes: string;
  isActive: boolean;
  openingBalance: number;
  openingAsOf: string;
}

export function NewCustomerView() {
  return (
    <>
      <PageHeader title="Add Customer" breadcrumbs={[{ label: "Customer Khata", href: "/customers" }, { label: "Add" }]} description="Opens a khata for a customer who buys on credit. Walk-in cash customers don't need one." />
      <CustomerForm />
    </>
  );
}

export function EditCustomerView({ id }: { id: string }) {
  const state = useApi<{ customer: Customer }>(isRecordId(id) ? `/customers/${id}` : null);
  if (!isRecordId(id)) return <NotFound entity="Customer" backHref="/customers" />;
  return (
    <Loaded state={state} entity="Customer" backHref="/customers">
      {({ customer }) => (
        <>
          <PageHeader title={`Edit ${customer.businessName || customer.name}`} breadcrumbs={[{ label: "Customer Khata", href: "/customers" }, { label: customer.code, href: `/customers/${customer.id}` }, { label: "Edit" }]} />
          <CustomerForm key={`${customer.id}-${customer.version}`} customer={customer} />
        </>
      )}
    </Loaded>
  );
}

function CustomerForm({ customer }: { customer?: Customer }) {
  const router = useRouter();
  const canOpening = useCan("customers.opening_balance");
  const isEdit = !!customer;
  const [v, setV] = useState<FormState>({
    businessName: customer?.businessName ?? "",
    name: customer?.name ?? "",
    phone: customer?.phone ? displayPhone(customer.phone) : "",
    city: customer?.city ?? "",
    address: customer?.address ?? "",
    partyType: customer?.partyType ?? "RETAIL",
    cnic: "",
    ntn: customer?.ntn ?? "",
    creditLimit: customer ? rs(customer.creditLimit) : 0,
    paymentTermsDays: customer?.paymentTermsDays ?? 0,
    notes: customer?.notes ?? "",
    isActive: customer?.isActive ?? true,
    openingBalance: 0,
    openingAsOf: todayPK(),
  });
  const [errors, setErrors] = useState<Partial<Record<keyof FormState | "form", string>>>({});
  const [duplicate, setDuplicate] = useState<Array<{ id: string; code: string; name: string }> | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof FormState>(k: K, val: FormState[K]) => setV((s) => ({ ...s, [k]: val }));

  const validate = () => {
    const e: typeof errors = {};
    if (v.name.trim().length < 2) e.name = "Enter the customer's name";
    if (v.phone && !/^(\+?92|0)?3\d{2}[-\s]?\d{7}$|^0\d{2,3}[-\s]?\d{6,8}$/.test(v.phone.trim())) e.phone = "Enter a valid number, e.g. 0300-1234567";
    if (v.cnic && !/^\d{5}-?\d{7}-?\d$/.test(v.cnic.trim())) e.cnic = "CNIC must be 13 digits (12345-1234567-1)";
    if (v.openingBalance !== 0 && !v.openingAsOf) e.openingAsOf = "Enter the date of the balance";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async (confirmDuplicatePhone = false) => {
    if (!validate()) return;
    setBusy(true);
    setErrors({});
    const body = {
      name: v.name.trim(),
      businessName: v.businessName.trim() || null,
      phone: v.phone.trim() || null,
      city: v.city.trim() || null,
      address: v.address.trim() || null,
      partyType: v.partyType,
      ntn: v.ntn.trim() || null,
      creditLimit: toAmount(v.creditLimit),
      paymentTermsDays: v.paymentTermsDays,
      notes: v.notes.trim() || null,
      ...(v.cnic.trim() ? { cnic: v.cnic.trim() } : {}),
    };
    try {
      if (isEdit && customer) {
        await api(`/customers/${customer.id}`, { method: "PATCH", body: { ...body, version: customer.version, isActive: v.isActive } });
        refreshAll();
        toast.success("Customer updated");
        router.push(`/customers/${customer.id}`);
      } else {
        const r = await api<{ customer: Customer }>("/customers", { method: "POST", body: { ...body, confirmDuplicatePhone } });
        if (v.openingBalance !== 0 && canOpening) {
          try {
            await api(`/customers/${r.customer.id}/opening-balance`, { method: "POST", body: { amount: toAmount(v.openingBalance), asOf: v.openingAsOf } });
          } catch (e) {
            toast.error("Customer saved, but the opening balance was not", { description: `${errorMessage(e)} You can add it from the customer's page.` });
          }
        }
        refreshAll();
        toast.success("Customer added", { description: `${r.customer.code} · ${r.customer.businessName || r.customer.name}` });
        router.push(`/customers/${r.customer.id}`);
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === "POSSIBLE_DUPLICATE") {
        setDuplicate((e.details as { matches?: Array<{ id: string; code: string; name: string }> })?.matches ?? []);
      } else if (e instanceof ApiError && e.code === "EDIT_CONFLICT") {
        setErrors({ form: e.message });
      } else {
        setErrors({ form: errorMessage(e) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      noValidate
      className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]"
    >
      <SectionCard title="Customer details">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Customer name" htmlFor="c-name" required error={errors.name}>
            <Input id="c-name" value={v.name} onChange={(e) => set("name", e.target.value)} autoFocus={!isEdit} />
          </Field>
          <Field label="Business / shop name" htmlFor="c-biz" hint="Optional">
            <Input id="c-biz" value={v.businessName} onChange={(e) => set("businessName", e.target.value)} />
          </Field>
          <Field label="Mobile number" htmlFor="c-phone" error={errors.phone}>
            <Input id="c-phone" inputMode="tel" placeholder="0300-1234567" value={v.phone} onChange={(e) => { set("phone", e.target.value); setDuplicate(null); }} />
          </Field>
          <Field label="Customer type" htmlFor="c-type">
            <Select value={v.partyType} onValueChange={(t) => set("partyType", t as PartyType)}>
              <SelectTrigger id="c-type" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{TYPES.map((t) => <SelectItem key={t} value={t}>{PARTY_LABELS[t]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {duplicate && (
            <InfoNote tone="warning" className="md:col-span-2">
              This number is already used by{" "}
              {duplicate.map((d, i) => (
                <span key={d.id}>{i > 0 && ", "}<Link className="font-medium underline" href={`/customers/${d.id}`}>{d.name} ({d.code})</Link></span>
              ))}
              . Make sure this isn&apos;t the same customer.{" "}
              <Button type="button" size="sm" variant="outline" className="ms-1 h-7" disabled={busy} onClick={() => void save(true)}>Save as a separate customer</Button>
            </InfoNote>
          )}
          <Field label="City" htmlFor="c-city">
            <Input id="c-city" value={v.city} onChange={(e) => set("city", e.target.value)} />
          </Field>
          <Field label="Address" htmlFor="c-addr">
            <Input id="c-addr" value={v.address} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field label="CNIC" htmlFor="c-cnic" error={errors.cnic} hint={isEdit ? (customer?.cnic ? `On file: ${customer.cnic}. Leave empty to keep it.` : "Optional") : "Optional. Shown masked after saving."}>
            <Input id="c-cnic" placeholder="12345-1234567-1" value={v.cnic} onChange={(e) => set("cnic", e.target.value)} />
          </Field>
          <Field label="NTN" htmlFor="c-ntn">
            <Input id="c-ntn" value={v.ntn} onChange={(e) => set("ntn", e.target.value)} />
          </Field>
          <Field label="Notes" htmlFor="c-notes" className="md:col-span-2">
            <Textarea id="c-notes" rows={2} value={v.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </div>
      </SectionCard>

      <div className="space-y-4 xl:sticky xl:top-20">
        <SectionCard title="Credit (khata)">
          <div className="space-y-3">
            <Field label="Credit limit (Rs)" htmlFor="c-limit" hint="0 = no limit set.">
              <NumberInput id="c-limit" value={v.creditLimit} onValueChange={(n) => set("creditLimit", n)} />
            </Field>
            <Field label="Payment terms (days)" htmlFor="c-terms">
              <NumberInput id="c-terms" value={v.paymentTermsDays} onValueChange={(n) => set("paymentTermsDays", Math.min(365, Math.trunc(n)))} decimals={0} />
            </Field>
            {!isEdit && canOpening && (
              <>
                <Field label="Opening balance from the paper khata (Rs)" htmlFor="c-open" hint="What the customer already owed on that date. Use a minus sign for an advance. Leave 0 for a new customer.">
                  <NumberInput id="c-open" value={v.openingBalance} onValueChange={(n) => set("openingBalance", n)} allowNegative />
                </Field>
                {v.openingBalance !== 0 && (
                  <Field label="Balance as of" htmlFor="c-open-date" error={errors.openingAsOf}>
                    <Input id="c-open-date" type="date" max={todayPK()} value={v.openingAsOf} onChange={(e) => set("openingAsOf", e.target.value)} />
                  </Field>
                )}
              </>
            )}
            {isEdit && (
              <>
                <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                  Current balance: <strong className="num">Rs {rs(customer!.balance).toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong>
                  <p className="mt-0.5 text-muted-foreground">The balance comes from bills and payments and can&apos;t be edited here.</p>
                </div>
                <Field label="Account status" htmlFor="c-status">
                  <Select value={v.isActive ? "1" : "0"} onValueChange={(x) => set("isActive", x === "1")}>
                    <SelectTrigger id="c-status" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">Active</SelectItem>
                      <SelectItem value="0">Inactive (no new bills or payments)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </>
            )}
          </div>
        </SectionCard>
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={busy}>{isEdit ? "Save changes" : "Add customer"}</Button>
          <Button type="button" variant="outline" asChild>
            <Link href={isEdit && customer ? `/customers/${customer.id}` : "/customers"}>Cancel</Link>
          </Button>
        </div>
        {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ khata (detail) */

const ENTRY_LABELS: Record<KhataEntry["type"], string> = {
  OPENING: "Opening balance",
  OPENING_REVERSAL: "Opening balance reversed",
  SALES_INVOICE: "Bill",
  SALES_INVOICE_REVERSAL: "Bill cancelled",
  SALES_INVOICE_EDIT_OUT: "Bill edited: old amount taken out",
  SALES_INVOICE_EDIT: "Bill edited: corrected amount",
  PAYMENT: "Payment received",
  PAYMENT_REVERSAL: "Payment reversed",
};

export function CustomerDetailView({ id }: { id: string }) {
  const valid = isRecordId(id);
  const khata = useApi<Khata>(valid ? `/customers/${id}/khata` : null);
  const bills = useApi<{ bills: BillListItem[] }>(valid ? `/bills?customerId=${id}&limit=1000` : null);
  const payments = useApi<{ payments: PaymentListItem[] }>(valid ? `/payments?customerId=${id}&limit=1000` : null);
  const canManage = useCan("customers.manage");
  const canBill = useCan("bills.create");
  const canPay = useCan("payments.create");
  const canOpening = useCan("customers.opening_balance");
  if (!valid) return <NotFound entity="Customer" backHref="/customers" />;

  return (
    <Loaded state={khata} entity="Customer" backHref="/customers">
      {({ customer, summary, entries }) => {
        const balance = rs(summary.balance);
        const opening = rs(summary.opening);
        const hasOpening = entries.some((e) => e.type === "OPENING");
        const title = customer.businessName || customer.name;
        const entryColumns: Column<KhataEntry>[] = [
          { id: "date", header: "Date", cell: (e) => <span className="num">{formatDate(e.date)}</span> },
          {
            id: "what",
            header: "Details",
            cell: (e) => (
              <div>
                <div className="font-medium">
                  {ENTRY_LABELS[e.type]}{" "}
                  {e.documentNumber && (
                    <Link className="num text-primary hover:underline" href={e.type.startsWith("SALES_INVOICE") ? `/bills/${e.sourceId}` : `/sales/payments/${e.sourceId}`}>
                      {e.documentNumber}
                    </Link>
                  )}
                </div>
                {e.description && <div className="line-clamp-1 text-xs text-muted-foreground">{e.description}</div>}
              </div>
            ),
          },
          { id: "debit", header: "Billed (Dr)", cell: (e) => <Money value={rs(e.debit)} hideZero />, align: "right" },
          { id: "credit", header: "Paid (Cr)", cell: (e) => <Money value={rs(e.credit)} hideZero className="text-success" />, align: "right" },
          { id: "balance", header: "Balance", cell: (e) => <Money value={rs(e.balance)} className="font-medium" colorize />, align: "right" },
        ];
        return (
          <>
            <PageHeader
              title={title}
              breadcrumbs={[{ label: "Customer Khata", href: "/customers" }, { label: customer.code }]}
              description={[customer.businessName ? customer.name : null, displayPhone(customer.phone) !== "—" ? displayPhone(customer.phone) : null, customer.city].filter(Boolean).join(" · ") || undefined}
              meta={!customer.isActive ? <StatusBadge status="INACTIVE" /> : undefined}
              actions={
                <>
                  {canManage && (
                    <Button asChild variant="outline" size="sm" className="h-8">
                      <Link href={`/customers/${customer.id}/edit`}><Pencil /> Edit</Link>
                    </Button>
                  )}
                  {canOpening && !hasOpening && <OpeningBalanceDialog customer={customer} />}
                  {canPay && customer.isActive && <RecordPaymentDialog customerId={customer.id} trigger={<Button variant="outline" size="sm" className="h-8"><HandCoins /> Record payment</Button>} />}
                  {canBill && customer.isActive && (
                    <Button asChild size="sm" className="h-8">
                      <Link href={`/bills/new?customer=${customer.id}`}><FileText /> Record a bill</Link>
                    </Button>
                  )}
                </>
              }
            />
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label={balance < 0 ? "Advance we hold" : "Balance due"} emphasis={balance > 0 ? "danger" : "success"} featured={balance > 0} value={<Money value={Math.abs(balance)} />} hint={balance > 0 ? "What this customer owes us" : balance < 0 ? "Paid ahead; used against future bills" : "Nothing owed"} />
              <StatCard label="Total billed" value={<Money value={rs(summary.billed)} decimals={0} />} hint={`${summary.billCount} bills`} />
              <StatCard label="Total received" emphasis="success" value={<Money value={rs(summary.received)} decimals={0} />} hint="All payments, net of reversals" />
              <StatCard label="Bills not fully paid" emphasis="warning" value={summary.openBills} hint={<><Money value={rs(summary.pendingOnBills)} decimals={0} /> pending on them</>} />
            </div>
            <div className="mb-4 rounded-xl border bg-card px-4 py-3 text-sm">
              <span className="text-muted-foreground">How the balance adds up: </span>
              <span className="num">
                {opening !== 0 && <>opening <Money value={opening} /> + </>}billed <Money value={rs(summary.billed)} /> − received <Money value={rs(summary.received)} /> = <strong><Money value={balance} /></strong>
              </span>
              {rs(customer.creditLimit) > 0 && <span className="ms-2 text-xs text-muted-foreground">(credit limit <Money value={rs(customer.creditLimit)} decimals={0} />{balance > rs(customer.creditLimit) && <span className="font-medium text-destructive">, over the limit</span>})</span>}
            </div>
            <Tabs defaultValue="khata">
              <TabsList className="max-w-full justify-start overflow-x-auto">
                <TabsTrigger value="khata">Khata statement</TabsTrigger>
                <TabsTrigger value="bills">Bills ({summary.billCount})</TabsTrigger>
                <TabsTrigger value="payments">Payments</TabsTrigger>
                <TabsTrigger value="details">Details</TabsTrigger>
              </TabsList>
              <TabsContent value="khata" className="mt-3">
                <DataTable data={entries} columns={entryColumns} getRowId={(e) => `${e.sourceId}-${e.type}-${e.date}-${e.balance}`} pageSize={50} exportFileName={`khata-${customer.code}`} emptyTitle="No entries yet" emptyDescription="Bills, payments and the opening balance appear here in date order." />
              </TabsContent>
              <TabsContent value="bills" className="mt-3">
                <Loaded state={bills} rows={4}>
                  {({ bills: rows }) => (
                    <DataTable data={rows} columns={billColumns({ withCustomer: false })} getRowId={(b) => b.id} rowHref={(b) => `/bills/${b.id}`} defaultSort={{ id: "date", desc: true }} searchText={(b) => `${b.number} ${b.bookRef ?? ""}`} searchPlaceholder="Bill or book number…" exportFileName={`bills-${customer.code}`} emptyTitle="No bills yet"
                      footer={(r) => ({ number: <span className="text-xs">{r.length} bills</span>, total: <Money value={sumRs(r.filter((b) => b.status === "POSTED"), (b) => b.total)} decimals={0} />, paid: <Money value={sumRs(r, (b) => b.paid)} decimals={0} />, pending: <Money value={sumRs(r, (b) => b.pending)} decimals={0} className="font-semibold" /> })} />
                  )}
                </Loaded>
              </TabsContent>
              <TabsContent value="payments" className="mt-3">
                <Loaded state={payments} rows={4}>
                  {({ payments: rows }) => (
                    <DataTable data={rows} columns={paymentColumns({ withCustomer: false })} getRowId={(p) => p.id} rowHref={(p) => `/sales/payments/${p.id}`} defaultSort={{ id: "date", desc: true }} exportFileName={`payments-${customer.code}`} emptyTitle="No payments yet" />
                  )}
                </Loaded>
              </TabsContent>
              <TabsContent value="details" className="mt-3">
                <SectionCard>
                  <DetailList
                    items={[
                      { label: "Code", value: customer.code },
                      { label: "Type", value: PARTY_LABELS[customer.partyType] },
                      { label: "Phone", value: displayPhone(customer.phone) },
                      { label: "City", value: customer.city ?? "—" },
                      { label: "Address", value: customer.address ?? "—" },
                      { label: "CNIC", value: customer.cnic ?? "—" },
                      { label: "NTN", value: customer.ntn ?? "—" },
                      { label: "Payment terms", value: customer.paymentTermsDays ? `${customer.paymentTermsDays} days` : "—" },
                      { label: "Notes", value: customer.notes ?? "—" },
                      { label: "Added", value: formatDate(customer.createdAt.slice(0, 10)) },
                    ]}
                  />
                </SectionCard>
              </TabsContent>
            </Tabs>
          </>
        );
      }}
    </Loaded>
  );
}

function OpeningBalanceDialog({ customer }: { customer: Customer }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const [asOf, setAsOf] = useState(todayPK());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/customers/${customer.id}/opening-balance`, { method: "POST", body: { amount: toAmount(amount), asOf, note: note.trim() || undefined } });
      refreshAll();
      toast.success("Opening balance recorded");
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8"><Scale /> Opening balance</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Opening balance for {customer.businessName || customer.name}</DialogTitle>
          <DialogDescription>Carry the balance over from the paper khata. It can be entered only once per customer and can&apos;t be edited afterwards.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Amount (Rs)" htmlFor="ob-amt" hint="Minus for an advance">
            <NumberInput id="ob-amt" value={amount} onValueChange={setAmount} allowNegative autoFocus />
          </Field>
          <Field label="As of date" htmlFor="ob-date">
            <Input id="ob-date" type="date" max={todayPK()} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </Field>
          <Field label="Note" htmlFor="ob-note" className="sm:col-span-2" hint="e.g. Paper khata page number">
            <Input id="ob-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        {amount !== 0 && <p className="text-sm">{amount > 0 ? "The customer owed us" : "We held an advance of"} <strong><Money value={Math.abs(amount)} /></strong> on {formatDate(asOf)}.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={busy || amount === 0 || !asOf}>Record opening balance</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
