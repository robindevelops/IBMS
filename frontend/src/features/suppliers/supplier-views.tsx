"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Banknote, PackagePlus, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgingTable, type AgingRow } from "@/components/business/aging-table";
import { LedgerStatement } from "@/components/business/ledger-statement";
import { PaymentDialog } from "@/components/business/payment-dialog";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DetailList, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { purchaseRow } from "@/lib/data/selectors";
import { PAYMENT_METHOD_LABELS, formatDate } from "@/lib/domain/format";
import { supplierLedger } from "@/lib/domain/ledger";
import { sum } from "@/lib/domain/money";
import type { Payment, Supplier } from "@/types/domain";
import { SupplierForm } from "./supplier-form";

interface SupplierRow {
  supplier: Supplier;
  balance: number;
  over90: number;
  bills: number;
}

export function SuppliersListView() {
  const { state, derived } = useData();
  const rows = useMemo<SupplierRow[]>(
    () =>
      state.suppliers.map((s) => {
        const pos = derived.payables.bySupplier.get(s.id);
        return { supplier: s, balance: pos?.balance ?? 0, over90: pos?.aging.over90 ?? 0, bills: state.purchases.filter((p) => p.supplierId === s.id && p.status === "POSTED").length };
      }),
    [state.suppliers, state.purchases, derived.payables],
  );

  const columns: Column<SupplierRow>[] = [
    { id: "name", header: "Supplier", cell: (r) => <div><div className="font-medium">{r.supplier.businessName}</div><div className="text-xs text-muted-foreground">{r.supplier.code} · {r.supplier.name}</div></div>, sortValue: (r) => r.supplier.businessName },
    { id: "phone", header: "Phone", cell: (r) => <span className="num text-xs">{r.supplier.phone}</span>, sortValue: (r) => r.supplier.phone, hideBelow: "md" },
    { id: "city", header: "City", cell: (r) => r.supplier.city, sortValue: (r) => r.supplier.city, hideBelow: "lg" },
    { id: "bills", header: "Bills", cell: (r) => <span className="num">{r.bills}</span>, sortValue: (r) => r.bills, align: "right", hideBelow: "md" },
    { id: "terms", header: "Terms", cell: (r) => (r.supplier.paymentTermsDays ? `${r.supplier.paymentTermsDays} days` : "Cash"), sortValue: (r) => r.supplier.paymentTermsDays, hideBelow: "lg" },
    { id: "balance", header: "We owe", cell: (r) => <Money value={r.balance} className={r.balance > 0 ? "font-semibold" : "text-muted-foreground"} />, sortValue: (r) => r.balance, align: "right" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.supplier.status} />, sortValue: (r) => r.supplier.status },
  ];
  const filters: FilterDef<SupplierRow>[] = [
    { id: "balance", label: "Balance", options: [{ value: "owe", label: "We owe" }, { value: "clear", label: "Settled" }, { value: "advance", label: "Advance paid" }], predicate: (r, v) => (v === "owe" ? r.balance > 0 : v === "advance" ? r.balance < 0 : r.balance === 0) },
    { id: "status", label: "Status", options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }], predicate: (r, v) => r.supplier.status === v },
  ];

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Mills, distributors and part makers we buy from, with what we owe each."
        actions={<Button asChild size="sm" className="h-8"><Link href="/suppliers/new"><Plus /> Add supplier</Link></Button>}
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Suppliers" value={rows.length} />
        <StatCard label="Total payable" emphasis="warning" value={<Money value={derived.payables.total} decimals={0} />} href="/suppliers/outstanding" />
        <StatCard label="Over 90 days" emphasis="danger" value={<Money value={sum(rows, (r) => r.over90)} decimals={0} />} hint="Oldest unpaid bills" href="/suppliers/outstanding" />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.supplier.id}
        searchText={(r) => `${r.supplier.businessName} ${r.supplier.name} ${r.supplier.phone} ${r.supplier.code} ${r.supplier.city}`}
        filters={filters}
        defaultSort={{ id: "balance", desc: true }}
        rowHref={(r) => `/suppliers/${r.supplier.id}`}
        exportFileName="suppliers"
        footer={(v) => ({ name: <span className="text-xs">{v.length} suppliers</span>, balance: <Money value={sum(v, (r) => r.balance)} className="font-semibold" /> })}
      />
    </>
  );
}

export function SupplierDetailView({ id }: { id: string }) {
  const { state, derived } = useData();
  const supplier = derived.supplierById.get(id);
  const ledger = useMemo(() => supplierLedger(state, id), [state, id]);
  const bills = useMemo(() => state.purchases.filter((p) => p.supplierId === id).map((p) => purchaseRow(p, derived)), [state.purchases, id, derived]);
  const payments = state.payments.filter((p) => p.partyType === "SUPPLIER" && p.partyId === id);
  const products = state.products.filter((p) => p.supplierId === id);
  if (!supplier) return <RecordNotFound entity="Supplier" backHref="/suppliers" backLabel="Back to suppliers" />;
  const pos = derived.payables.bySupplier.get(id);
  const balance = pos?.balance ?? 0;
  const posted = bills.filter((b) => b.purchase.status === "POSTED");

  const billColumns: Column<(typeof bills)[number]>[] = [
    { id: "number", header: "Bill", cell: (r) => <div><span className="num font-medium text-primary">{r.purchase.number}</span><div className="text-xs text-muted-foreground">Supplier # {r.purchase.supplierBillNo}</div></div>, sortValue: (r) => r.purchase.number },
    { id: "date", header: "Date", cell: (r) => formatDate(r.purchase.date), sortValue: (r) => r.purchase.date },
    { id: "items", header: "Items", cell: (r) => r.purchase.lines.length, sortValue: (r) => r.purchase.lines.length, align: "right", hideBelow: "md" },
    { id: "total", header: "Total", cell: (r) => <Money value={r.total} />, sortValue: (r) => r.total, align: "right" },
    { id: "outstanding", header: "Unpaid", cell: (r) => <Money value={r.outstanding} hideZero />, sortValue: (r) => r.outstanding, align: "right" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.paymentState} />, sortValue: (r) => r.paymentState },
  ];
  const payColumns: Column<Payment>[] = [
    { id: "number", header: "Voucher", cell: (p) => <span className="num font-medium">{p.number}</span>, sortValue: (p) => p.number },
    { id: "date", header: "Date", cell: (p) => formatDate(p.date), sortValue: (p) => p.date },
    { id: "method", header: "Method", cell: (p) => PAYMENT_METHOD_LABELS[p.method], sortValue: (p) => p.method },
    { id: "account", header: "From", cell: (p) => derived.accountById.get(p.accountId)?.name, sortValue: (p) => p.accountId, hideBelow: "md" },
    { id: "ref", header: "Reference", cell: (p) => p.reference || "—", exportValue: (p) => p.reference, hideBelow: "md" },
    { id: "amount", header: "Amount", cell: (p) => <Money value={p.amount} />, sortValue: (p) => p.amount, align: "right" },
  ];

  return (
    <>
      <PageHeader
        title={supplier.businessName}
        breadcrumbs={[{ label: "Suppliers", href: "/suppliers" }, { label: supplier.code }]}
        description={`${supplier.code} · ${supplier.name} · ${supplier.phone} · ${supplier.city}`}
        meta={<StatusBadge status={supplier.status} />}
        actions={
          <>
            <Button asChild variant="outline" size="sm"><Link href={`/suppliers/${supplier.id}/edit`}><Pencil /> Edit</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href={`/purchases/new?supplier=${supplier.id}`}><PackagePlus /> New purchase</Link></Button>
            <PaymentDialog partyType="SUPPLIER" partyId={supplier.id} trigger={<Button size="sm" className="h-8"><Banknote /> Pay supplier</Button>} />
          </>
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={balance < 0 ? "Advance with supplier" : "We owe"} emphasis={balance > 0 ? "warning" : "success"} value={<Money value={Math.abs(balance)} />} hint={pos?.lastActivity ? `Last activity ${formatDate(pos.lastActivity)}` : undefined} />
        <StatCard label="Over 90 days" emphasis={pos && pos.aging.over90 > 0 ? "danger" : undefined} value={<Money value={pos?.aging.over90 ?? 0} decimals={0} />} />
        <StatCard label="Purchases (all time)" value={<Money value={sum(posted, (b) => b.total)} decimals={0} />} hint={`${posted.length} bills`} />
        <StatCard label="Products supplied" value={products.length} hint="Set as main supplier" />
      </div>
      <Tabs defaultValue="ledger" className="mt-4">
        <TabsList>
          <TabsTrigger value="ledger">Ledger</TabsTrigger>
          <TabsTrigger value="bills">Purchase bills ({posted.length})</TabsTrigger>
          <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
        </TabsList>
        <TabsContent value="ledger" className="mt-3">
          <LedgerStatement entries={ledger} partyName={supplier.businessName} partyCode={supplier.code} title="Supplier account statement" balanceLabel="Positive balance = we owe the supplier" debitLabel="Debit (paid/returned)" creditLabel="Credit (billed)" />
        </TabsContent>
        <TabsContent value="bills" className="mt-3">
          <DataTable data={bills} columns={billColumns} getRowId={(r) => r.purchase.id} rowHref={(r) => `/purchases/${r.purchase.id}`} defaultSort={{ id: "date", desc: true }} dense exportFileName={`bills-${supplier.code}`} emptyTitle="No purchase bills" />
        </TabsContent>
        <TabsContent value="payments" className="mt-3">
          <DataTable data={payments} columns={payColumns} getRowId={(p) => p.id} defaultSort={{ id: "date", desc: true }} dense exportFileName={`supplier-payments-${supplier.code}`} emptyTitle="No payments yet" />
        </TabsContent>
        <TabsContent value="details" className="mt-3">
          <SectionCard title="Supplier details">
            <DetailList
              columns={3}
              items={[
                { label: "Code", value: supplier.code },
                { label: "Contact", value: supplier.name },
                { label: "Phone", value: supplier.phone },
                { label: "City", value: supplier.city },
                { label: "Address", value: supplier.address },
                { label: "NTN", value: supplier.ntn },
                { label: "STRN", value: supplier.strn },
                { label: "Bank", value: supplier.bankName },
                { label: "Account", value: supplier.bankAccount ? `••••${supplier.bankAccount.slice(-4)}` : "" },
                { label: "Payment terms", value: supplier.paymentTermsDays ? `${supplier.paymentTermsDays} days` : "Cash" },
                { label: "Opening balance", value: <Money value={supplier.openingBalance} /> },
                { label: "Products", value: products.map((p) => p.name).slice(0, 6).join(", ") + (products.length > 6 ? ` +${products.length - 6} more` : "") },
              ]}
            />
          </SectionCard>
        </TabsContent>
      </Tabs>
    </>
  );
}

export function NewSupplierView() {
  return (
    <>
      <PageHeader title="Add Supplier" breadcrumbs={[{ label: "Suppliers", href: "/suppliers" }, { label: "Add" }]} />
      <SupplierForm />
    </>
  );
}

export function EditSupplierView({ id }: { id: string }) {
  const { derived } = useData();
  const supplier = derived.supplierById.get(id);
  if (!supplier) return <RecordNotFound entity="Supplier" backHref="/suppliers" backLabel="Back to suppliers" />;
  return (
    <>
      <PageHeader title={`Edit ${supplier.businessName}`} breadcrumbs={[{ label: "Suppliers", href: "/suppliers" }, { label: supplier.code, href: `/suppliers/${supplier.id}` }, { label: "Edit" }]} />
      <SupplierForm key={supplier.id} supplier={supplier} />
    </>
  );
}

export function SupplierOutstandingView() {
  const { state, derived } = useData();
  const rows = useMemo<AgingRow[]>(
    () =>
      state.suppliers
        .map((s) => ({ s, pos: derived.payables.bySupplier.get(s.id) }))
        .filter(({ pos }) => (pos?.balance ?? 0) > 0.5)
        .map(({ s, pos }) => ({ id: s.id, name: s.businessName, code: s.code, phone: s.phone, href: `/suppliers/${s.id}`, balance: pos!.balance, aging: pos!.aging, lastActivity: pos!.lastActivity })),
    [state.suppliers, derived.payables],
  );
  return (
    <>
      <PageHeader title="Supplier Outstanding" breadcrumbs={[{ label: "Suppliers", href: "/suppliers" }, { label: "Outstanding" }]} description="What we owe each supplier, by age of the unpaid bills (FIFO)." />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCard label="Total payable" emphasis="warning" value={<Money value={sum(rows, (r) => r.balance)} decimals={0} />} hint={`${rows.length} suppliers`} />
        <StatCard label="Over 90 days" emphasis="danger" value={<Money value={sum(rows, (r) => r.aging.over90)} decimals={0} />} />
      </div>
      <AgingTable rows={rows} exportFileName="supplier-outstanding" action={(r) => <PaymentDialog partyType="SUPPLIER" partyId={r.id} trigger={<Button size="sm" variant="outline" className="h-7"><Banknote /> Pay</Button>} />} />
    </>
  );
}
