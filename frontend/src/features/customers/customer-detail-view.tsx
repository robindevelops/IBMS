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
import { PAYMENT_METHOD_LABELS, formatDate } from "@/lib/domain/format";
import { customerAccountSummary } from "@/lib/domain/finance";
import { customerLedger, returnValue } from "@/lib/domain/ledger";
import { jobCharge, PRICING_MODEL_LABELS } from "@/lib/domain/machines";
import { sum } from "@/lib/domain/money";
import { PARTY_TYPE_LABELS } from "@/lib/domain/parties";
import type { MachineJob, Payment, SalesReturn } from "@/types/domain";
import { BillStatusBadge, billRow, type BillRow } from "@/features/bills/bill-rows";

export function CustomerDetailView({ id }: { id: string }) {
  const { state, derived } = useData();
  const customer = derived.customerById.get(id);
  const ledger = useMemo(() => customerLedger(state, id), [state, id]);
  const bills = state.salesInvoices.filter((i) => i.customerId === id && i.status !== "DRAFT").map((i) => billRow(state, derived, i));
  const summary = useMemo(() => customerAccountSummary(state, id), [state, id]);
  const payments = state.payments.filter((p) => p.partyType === "CUSTOMER" && p.partyId === id);
  const returns = state.salesReturns.filter((r) => r.customerId === id);
  const jobs = state.machineJobs.filter((j) => j.customerId === id);

  if (!customer || customer.isWalkIn) return <RecordNotFound entity="Customer" backHref="/customers" backLabel="Back to customers" />;

  const pos = derived.receivables.byCustomer.get(id);
  const balance = pos?.balance ?? 0;
  const aging = pos?.aging;
  const limitUsed = customer.creditLimit > 0 ? Math.min((Math.max(balance, 0) / customer.creditLimit) * 100, 100) : null;
  const lastPayment = [...payments].filter((p) => p.direction === "RECEIPT").sort((a, b) => b.date.localeCompare(a.date))[0];
  const liveBills = bills.filter((r) => r.state !== "CANCELLED");
  const openBills = liveBills.filter((r) => r.pending > 0);
  const partialBills = liveBills.filter((r) => r.state === "PARTIAL");

  const billColumns: Column<BillRow>[] = [
    { id: "number", header: "Bill no.", cell: (r) => <span className="num font-medium text-primary">{r.invoice.number}</span>, sortValue: (r) => r.invoice.number },
    { id: "date", header: "Date", cell: (r) => formatDate(r.invoice.date), sortValue: (r) => r.invoice.date },
    { id: "kind", header: "Type", cell: (r) => (r.invoice.kind === "MACHINE_SERVICE" ? "Machine service" : "Goods"), sortValue: (r) => r.invoice.kind, hideBelow: "xl" },
    { id: "total", header: "Bill amount", cell: (r) => <Money value={r.total} />, sortValue: (r) => r.total, align: "right" },
    { id: "paid", header: "Paid", cell: (r) => <Money value={r.paid} hideZero className="text-success" />, sortValue: (r) => r.paid, align: "right", hideBelow: "md" },
    { id: "returned", header: "Returns", cell: (r) => <Money value={r.returned} hideZero className="text-muted-foreground" />, sortValue: (r) => r.returned, align: "right", hideBelow: "xl" },
    { id: "pending", header: "Pending", cell: (r) => <Money value={r.pending} hideZero className={r.pending > 0 ? "font-semibold text-destructive" : ""} />, sortValue: (r) => r.pending, align: "right" },
    { id: "status", header: "Status", cell: (r) => <BillStatusBadge state={r.state} />, sortValue: (r) => r.state, exportValue: (r) => r.state },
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          featured={balance > 0}
          label={balance < 0 ? "Advance held (we owe them)" : "Outstanding balance"}
          emphasis={balance > 0 ? "danger" : "success"}
          value={<Money value={Math.abs(balance)} />}
          hint={
            balance > 0
              ? aging && aging.over90 > 0
                ? `Rs ${Math.round(aging.over90).toLocaleString("en-US")} is over 90 days old`
                : "Customer owes us"
              : balance < 0
                ? "Customer has paid in advance"
                : "Nothing pending"
          }
        />
        <StatCard
          label="Total billed"
          emphasis="primary"
          value={<Money value={summary.billed} decimals={0} />}
          hint={`${summary.billCount} bill${summary.billCount === 1 ? "" : "s"}${summary.lastBillDate ? ` · last on ${formatDate(summary.lastBillDate)}` : ""}`}
        />
        <StatCard
          label="Total received"
          emphasis="success"
          value={<Money value={summary.received - summary.refunds} decimals={0} />}
          hint={lastPayment ? `Last: Rs ${Math.round(lastPayment.amount).toLocaleString("en-US")} on ${formatDate(lastPayment.date)}` : "No payments yet"}
        />
        <StatCard
          label="Bills not fully paid"
          emphasis={openBills.length ? "warning" : undefined}
          value={openBills.length}
          hint={openBills.length ? `${partialBills.length} partly paid · Rs ${Math.round(openBills.reduce((s, r) => s + r.pending, 0)).toLocaleString("en-US")} pending on bills` : "All bills settled"}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border border-border/70 bg-card px-5 py-3 text-sm shadow-xs">
        <span className="me-1 font-medium">How the balance adds up</span>
        {summary.opening > 0 && (
          <>
            <Part label="Opening balance" value={summary.opening} />
            <Op>+</Op>
          </>
        )}
        <Part label="Billed" value={summary.billed} />
        {summary.opening < 0 && (
          <>
            <Op>−</Op>
            <Part label="Opening advance" value={summary.opening} />
          </>
        )}
        {summary.returns > 0 && (
          <>
            <Op>−</Op>
            <Part label="Returns" value={summary.returns} />
          </>
        )}
        <Op>−</Op>
        <Part label="Received" value={summary.received} />
        {summary.refunds > 0 && (
          <>
            <Op>+</Op>
            <Part label="Refunds" value={summary.refunds} />
          </>
        )}
        <Op>=</Op>
        <Part label={balance < 0 ? "Advance" : "Balance"} value={balance} strong />
        {customer.creditLimit > 0 && limitUsed != null && (
          <span className="ms-auto flex items-center gap-2 text-xs text-muted-foreground">
            Credit limit <Money value={customer.creditLimit} decimals={0} /> · {limitUsed.toFixed(0)}% used
            <Progress value={limitUsed} className="h-1.5 w-20" />
          </span>
        )}
      </div>

      <Tabs defaultValue="khata" className="mt-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="khata">Khata statement</TabsTrigger>
          <TabsTrigger value="invoices">Bills ({liveBills.length})</TabsTrigger>
          <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
          <TabsTrigger value="returns">Returns ({returns.length})</TabsTrigger>
          <TabsTrigger value="jobs">Machine jobs ({jobs.length})</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
        </TabsList>
        <TabsContent value="khata" className="mt-3">
          <LedgerStatement entries={ledger} partyName={customer.businessName} partyCode={customer.code} title="Customer account statement" balanceLabel="Positive balance = customer owes us" debitLabel="Debit (billed)" creditLabel="Credit (received)" />
        </TabsContent>
        <TabsContent value="invoices" className="mt-3">
          <DataTable
            data={bills}
            columns={billColumns}
            getRowId={(r) => r.invoice.id}
            rowHref={(r) => `/bills/${r.invoice.id}`}
            rowClassName={(r) => (r.state === "CANCELLED" ? "text-muted-foreground line-through decoration-muted-foreground/40" : undefined)}
            filters={[{ id: "status", label: "Payment", options: [{ value: "PAID", label: "Paid" }, { value: "PARTIAL", label: "Partially paid" }, { value: "PENDING", label: "Pending" }, { value: "CANCELLED", label: "Cancelled" }], predicate: (r, v) => r.state === v }]}
            defaultSort={{ id: "date", desc: true }}
            exportFileName={`bills-${customer.code}`}
            dense
            emptyTitle="No bills yet"
            footer={(v) => {
              const live = v.filter((r) => r.state !== "CANCELLED");
              return {
                total: <Money value={sum(live, (r) => r.total)} className="font-semibold" />,
                paid: <Money value={sum(live, (r) => r.paid)} />,
                returned: <Money value={sum(live, (r) => r.returned)} hideZero />,
                pending: <Money value={sum(live, (r) => r.pending)} className="font-semibold text-destructive" />,
              };
            }}
          />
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

function Part({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Money value={Math.abs(value)} decimals={0} className={strong ? "font-semibold" : "font-medium"} />
    </span>
  );
}

function Op({ children }: { children: React.ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}
