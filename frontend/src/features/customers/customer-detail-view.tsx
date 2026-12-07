"use client";

import Link from "next/link";
import { useMemo } from "react";
import { HandCoins, MessageCircle, Pencil, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LedgerStatement } from "@/components/business/ledger-statement";
import { PaymentDialog } from "@/components/business/payment-dialog";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DetailList, FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { invoiceRow, type InvoiceRow } from "@/lib/data/selectors";
import { PAYMENT_METHOD_LABELS, formatDate } from "@/lib/domain/format";
import { customerLedger, returnValue } from "@/lib/domain/ledger";
import { jobCharge, PRICING_MODEL_LABELS } from "@/lib/domain/machines";
import { sum } from "@/lib/domain/money";
import { PARTY_TYPE_LABELS } from "@/lib/domain/parties";
import type { MachineJob, Payment, SalesReturn } from "@/types/domain";

export function CustomerDetailView({ id }: { id: string }) {
  const { state, derived } = useData();
  const customer = derived.customerById.get(id);
  const ledger = useMemo(() => customerLedger(state, id), [state, id]);
  const invoices = useMemo(() => state.salesInvoices.filter((i) => i.customerId === id).map((i) => invoiceRow(i, derived)), [state.salesInvoices, id, derived]);
  const payments = state.payments.filter((p) => p.partyType === "CUSTOMER" && p.partyId === id);
  const returns = state.salesReturns.filter((r) => r.customerId === id);
  const jobs = state.machineJobs.filter((j) => j.customerId === id);

  if (!customer || customer.isWalkIn) return <RecordNotFound entity="Customer" backHref="/customers" backLabel="Back to customers" />;

  const pos = derived.receivables.byCustomer.get(id);
  const balance = pos?.balance ?? 0;
  const aging = pos?.aging;
  const limitUsed = customer.creditLimit > 0 ? Math.min((Math.max(balance, 0) / customer.creditLimit) * 100, 100) : null;
  const lastPayment = [...payments].filter((p) => p.direction === "RECEIPT").sort((a, b) => b.date.localeCompare(a.date))[0];
  const posted = invoices.filter((r) => r.invoice.status === "POSTED");

  const invoiceColumns: Column<InvoiceRow>[] = [
    { id: "number", header: "Invoice", cell: (r) => <span className="num font-medium text-primary">{r.invoice.number}</span>, sortValue: (r) => r.invoice.number },
    { id: "date", header: "Date", cell: (r) => formatDate(r.invoice.date), sortValue: (r) => r.invoice.date },
    { id: "kind", header: "Type", cell: (r) => (r.invoice.kind === "MACHINE_SERVICE" ? "Machine service" : "Goods"), sortValue: (r) => r.invoice.kind, hideBelow: "md" },
    { id: "total", header: "Total", cell: (r) => <Money value={r.total} />, sortValue: (r) => r.total, align: "right" },
    { id: "outstanding", header: "Outstanding", cell: (r) => <Money value={r.outstanding} hideZero className={r.outstanding > 0 ? "text-destructive" : ""} />, sortValue: (r) => r.outstanding, align: "right" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.paymentState} />, sortValue: (r) => r.paymentState },
  ];
  const paymentColumns: Column<Payment>[] = [
    { id: "number", header: "Voucher", cell: (p) => <span className="num font-medium">{p.number}</span>, sortValue: (p) => p.number },
    { id: "date", header: "Date", cell: (p) => formatDate(p.date), sortValue: (p) => p.date },
    { id: "method", header: "Method", cell: (p) => PAYMENT_METHOD_LABELS[p.method], sortValue: (p) => p.method },
    { id: "ref", header: "Reference", cell: (p) => p.reference || "—", exportValue: (p) => p.reference, hideBelow: "md" },
    { id: "amount", header: "Amount", cell: (p) => <Money value={p.direction === "RECEIPT" ? p.amount : -p.amount} colorize />, sortValue: (p) => p.amount, align: "right" },
  ];
  const returnColumns: Column<SalesReturn>[] = [
    { id: "number", header: "Return", cell: (r) => <span className="num">{r.number}</span>, sortValue: (r) => r.number },
    { id: "date", header: "Date", cell: (r) => formatDate(r.date), sortValue: (r) => r.date },
    { id: "reason", header: "Reason", cell: (r) => r.reason, sortValue: (r) => r.reason },
    { id: "value", header: "Value", cell: (r) => <Money value={returnValue(r)} />, sortValue: returnValue, align: "right" },
  ];
  const jobColumns: Column<MachineJob>[] = [
    { id: "number", header: "Job", cell: (j) => <span className="num font-medium text-primary">{j.number}</span>, sortValue: (j) => j.number },
    { id: "date", header: "Started", cell: (j) => formatDate(j.startDate), sortValue: (j) => j.startDate },
    { id: "machine", header: "Machine", cell: (j) => derived.machineById.get(j.machineId)?.name, sortValue: (j) => j.machineId, hideBelow: "md" },
    { id: "pricing", header: "Pricing", cell: (j) => PRICING_MODEL_LABELS[j.pricingModel], sortValue: (j) => j.pricingModel, hideBelow: "lg" },
    { id: "charge", header: "Charge", cell: (j) => <Money value={jobCharge(j)} />, sortValue: jobCharge, align: "right" },
    { id: "status", header: "Status", cell: (j) => <StatusBadge status={j.status} />, sortValue: (j) => j.status },
  ];

  return (
    <>
      <PageHeader
        title={customer.businessName}
        breadcrumbs={[{ label: "Customers", href: "/customers" }, { label: customer.code }]}
        description={`${customer.code} · ${customer.name} · ${customer.phone} · ${customer.city}`}
        meta={<StatusBadge status={customer.status} />}
        actions={
          <>
            <FutureFeatureButton feature="Sending payment reminders on WhatsApp">
              <MessageCircle /> Reminder
            </FutureFeatureButton>
            <Button asChild variant="outline" size="sm">
              <Link href={`/customers/${customer.id}/edit`}><Pencil /> Edit</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/sales/new?customer=${customer.id}`}><Receipt /> New sale</Link>
            </Button>
            <PaymentDialog partyType="CUSTOMER" partyId={customer.id} trigger={<Button size="sm" className="h-8"><HandCoins /> Receive payment</Button>} />
          </>
        }
      />

      {customer.status === "ON_HOLD" && <InfoNote tone="warning" className="mb-4">Account on hold: new sales must be paid in full until the hold is removed.</InfoNote>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={balance < 0 ? "Advance held (we owe)" : "Balance (customer owes)"}
          emphasis={balance > 0 ? "danger" : "success"}
          value={<Money value={Math.abs(balance)} />}
          hint={pos?.lastActivity ? `Last activity ${formatDate(pos.lastActivity)}` : "No activity yet"}
        />
        <StatCard
          label="Credit limit used"
          value={limitUsed == null ? "No limit" : `${limitUsed.toFixed(0)}%`}
          hint={customer.creditLimit > 0 ? <span className="block space-y-1"><Progress value={limitUsed ?? 0} className="h-1.5" /><span>of <Money value={customer.creditLimit} decimals={0} /></span></span> : "Set a limit to get billing warnings"}
        />
        <StatCard label="Over 90 days" emphasis={aging && aging.over90 > 0 ? "warning" : undefined} value={<Money value={aging?.over90 ?? 0} decimals={0} />} hint={`31–60: Rs ${Math.round(aging?.d31_60 ?? 0).toLocaleString("en-US")} · 61–90: Rs ${Math.round(aging?.d61_90 ?? 0).toLocaleString("en-US")}`} />
        <StatCard label="Last payment" value={lastPayment ? <Money value={lastPayment.amount} decimals={0} /> : "—"} hint={lastPayment ? `${formatDate(lastPayment.date)} · ${PAYMENT_METHOD_LABELS[lastPayment.method]}` : "No payments yet"} />
      </div>

      <Tabs defaultValue="khata" className="mt-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="khata">Khata / ledger</TabsTrigger>
          <TabsTrigger value="invoices">Invoices ({posted.length})</TabsTrigger>
          <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
          <TabsTrigger value="returns">Returns ({returns.length})</TabsTrigger>
          <TabsTrigger value="jobs">Machine jobs ({jobs.length})</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
        </TabsList>
        <TabsContent value="khata" className="mt-3">
          <LedgerStatement entries={ledger} partyName={customer.businessName} partyCode={customer.code} title="Customer account statement" balanceLabel="Positive balance = customer owes us" debitLabel="Debit (billed)" creditLabel="Credit (received)" />
        </TabsContent>
        <TabsContent value="invoices" className="mt-3">
          <DataTable data={invoices} columns={invoiceColumns} getRowId={(r) => r.invoice.id} rowHref={(r) => `/sales/invoices/${r.invoice.id}`} defaultSort={{ id: "date", desc: true }} exportFileName={`invoices-${customer.code}`} dense emptyTitle="No invoices yet" footer={(v) => ({ total: <Money value={sum(v.filter((r) => r.invoice.status === "POSTED"), (r) => r.total)} className="font-semibold" />, outstanding: <Money value={sum(v, (r) => r.outstanding)} className="font-semibold text-destructive" /> })} />
        </TabsContent>
        <TabsContent value="payments" className="mt-3">
          <DataTable data={payments} columns={paymentColumns} getRowId={(p) => p.id} defaultSort={{ id: "date", desc: true }} exportFileName={`payments-${customer.code}`} dense emptyTitle="No payments yet" />
        </TabsContent>
        <TabsContent value="returns" className="mt-3">
          <DataTable data={returns} columns={returnColumns} getRowId={(r) => r.id} defaultSort={{ id: "date", desc: true }} dense emptyTitle="No returns" />
        </TabsContent>
        <TabsContent value="jobs" className="mt-3">
          <DataTable data={jobs} columns={jobColumns} getRowId={(j) => j.id} rowHref={(j) => `/machines/jobs/${j.id}`} defaultSort={{ id: "date", desc: true }} dense emptyTitle="No press machine jobs" />
        </TabsContent>
        <TabsContent value="details" className="mt-3">
          <SectionCard title="Customer details">
            <DetailList
              columns={3}
              items={[
                { label: "Code", value: customer.code },
                { label: "Business", value: customer.businessName },
                { label: "Contact person", value: customer.name },
                { label: "Mobile", value: customer.phone },
                { label: "Other phone", value: customer.altPhone },
                { label: "Type", value: PARTY_TYPE_LABELS[customer.type] },
                { label: "City", value: customer.city },
                { label: "Address", value: customer.address },
                { label: "CNIC", value: customer.cnic ? `${customer.cnic.slice(0, 5)}-*******-${customer.cnic.slice(-1)}` : "" },
                { label: "NTN", value: customer.ntn },
                { label: "Payment terms", value: customer.paymentTermsDays ? `${customer.paymentTermsDays} days` : "Cash" },
                { label: "Opening balance", value: <Money value={customer.openingBalance} /> },
                { label: "Notes", value: customer.notes },
              ]}
            />
          </SectionCard>
        </TabsContent>
      </Tabs>
    </>
  );
}
