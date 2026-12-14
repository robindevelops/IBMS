"use client";

import Link from "next/link";
import { useMemo } from "react";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { isWithin } from "@/lib/domain/dates";
import { PAYMENT_METHOD_LABELS, formatDate } from "@/lib/domain/format";
import { sum } from "@/lib/domain/money";
import type { Payment, PaymentMethod } from "@/types/domain";

/** Customer payment history: receipts (and refunds) across all customers. */
export function SalesPaymentsView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const invoiceById = useMemo(() => new Map(state.salesInvoices.map((i) => [i.id, i])), [state.salesInvoices]);
  const rows = useMemo(() => state.payments.filter((p) => p.partyType === "CUSTOMER" && isWithin(p.date, filter.range)), [state.payments, filter.range]);
  const receipts = rows.filter((p) => p.direction === "RECEIPT");
  const refunds = rows.filter((p) => p.direction === "DISBURSEMENT");
  const signed = (p: Payment) => (p.direction === "RECEIPT" ? p.amount : -p.amount);

  const byMethod = (m: PaymentMethod[]) => sum(receipts.filter((p) => m.includes(p.method)), (p) => p.amount);

  const columns: Column<Payment>[] = [
    { id: "number", header: "Voucher", cell: (p) => <span className="num font-medium">{p.number}{p.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (p) => p.number },
    { id: "date", header: "Date", cell: (p) => formatDate(p.date), sortValue: (p) => p.date },
    {
      id: "customer",
      header: "Customer",
      cell: (p) => {
        const c = derived.customerById.get(p.partyId);
        if (!c) return "—";
        return c.isWalkIn ? "Walk-in Customer" : <Link href={`/customers/${c.id}`} className="hover:text-primary hover:underline">{c.businessName}</Link>;
      },
      sortValue: (p) => derived.customerById.get(p.partyId)?.businessName ?? "",
    },
    { id: "type", header: "Type", cell: (p) => <StatusBadge status={p.direction} label={p.direction === "RECEIPT" ? "Receipt" : "Refund"} />, sortValue: (p) => p.direction },
    { id: "method", header: "Method", cell: (p) => PAYMENT_METHOD_LABELS[p.method], sortValue: (p) => PAYMENT_METHOD_LABELS[p.method] },
    { id: "account", header: "Account", cell: (p) => derived.accountById.get(p.accountId)?.name ?? "—", sortValue: (p) => derived.accountById.get(p.accountId)?.name ?? "", hideBelow: "lg" },
    { id: "reference", header: "Reference", cell: (p) => p.reference || <span className="text-muted-foreground">—</span>, exportValue: (p) => p.reference, hideBelow: "md" },
    {
      id: "against",
      header: "Against",
      cell: (p) => {
        const inv = p.documentId ? invoiceById.get(p.documentId) : undefined;
        return inv ? <Link href={`/bills/${inv.id}`} className="num text-primary hover:underline">{inv.number}</Link> : <span className="text-xs text-muted-foreground">On account</span>;
      },
      exportValue: (p) => (p.documentId ? (invoiceById.get(p.documentId)?.number ?? "") : "On account"),
      hideBelow: "md",
    },
    { id: "amount", header: "Amount", cell: (p) => <Money value={signed(p)} colorize className="font-medium" />, sortValue: signed, align: "right" },
  ];

  const filters: FilterDef<Payment>[] = [
    { id: "type", label: "Type", options: [{ value: "RECEIPT", label: "Receipts" }, { value: "DISBURSEMENT", label: "Refunds" }], predicate: (p, v) => p.direction === v },
    { id: "method", label: "Method", options: (Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] })), predicate: (p, v) => p.method === v },
    { id: "account", label: "Account", options: state.moneyAccounts.map((a) => ({ value: a.id, label: a.name })), predicate: (p, v) => p.accountId === v },
  ];

  return (
    <>
      <PageHeader
        title="Payments Received"
        breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: "Payments Received" }]}
        description="Money actually received from customers, at the time of the bill or later on account, and refunds paid back."
        actions={<DateRangePicker value={filter} onChange={setFilter} />}
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total received" emphasis="success" value={<Money value={sum(receipts, (p) => p.amount)} decimals={0} />} hint={`${receipts.length} receipts`} />
        <StatCard label="Cash" value={<Money value={byMethod(["CASH"])} decimals={0} />} />
        <StatCard label="Bank, cheque & wallets" value={<Money value={byMethod(["BANK_TRANSFER", "CHEQUE", "RAAST", "JAZZCASH", "EASYPAISA"])} decimals={0} />} />
        <StatCard label="Refunds paid" emphasis="warning" value={<Money value={sum(refunds, (p) => p.amount)} decimals={0} />} hint={`${refunds.length} refunds`} />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(p) => p.id}
        searchText={(p) => `${p.number} ${derived.customerById.get(p.partyId)?.businessName ?? ""} ${p.reference}`}
        searchPlaceholder="Search voucher #, customer or reference…"
        filters={filters}
        defaultSort={{ id: "number", desc: true }}
        exportFileName="customer-payments"
        emptyTitle="No payments in this period"
        footer={(visible) => ({ number: <span className="text-xs">{visible.length} shown</span>, amount: <Money value={sum(visible, signed)} className="font-semibold" /> })}
      />
    </>
  );
}
