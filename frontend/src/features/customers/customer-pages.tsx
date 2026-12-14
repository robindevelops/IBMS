"use client";

import { useMemo } from "react";
import { HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgingTable, type AgingRow } from "@/components/business/aging-table";
import { PaymentDialog } from "@/components/business/payment-dialog";
import { InfoNote } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { sum } from "@/lib/domain/money";
import { CustomerForm } from "./customer-form";

export function NewCustomerView() {
  return (
    <>
      <PageHeader title="Add Customer" breadcrumbs={[{ label: "Customers", href: "/customers" }, { label: "Add" }]} description="Opens a khata (credit account). Walk-in cash customers do not need an account." />
      <CustomerForm />
    </>
  );
}

export function EditCustomerView({ id }: { id: string }) {
  const { derived } = useData();
  const customer = derived.customerById.get(id);
  if (!customer || customer.isWalkIn) return <RecordNotFound entity="Customer" backHref="/customers" backLabel="Back to customers" />;
  return (
    <>
      <PageHeader title={`Edit ${customer.businessName}`} breadcrumbs={[{ label: "Customers", href: "/customers" }, { label: customer.code, href: `/customers/${customer.id}` }, { label: "Edit" }]} />
      <CustomerForm key={customer.id} customer={customer} />
    </>
  );
}

export function CustomerOutstandingView() {
  const { state, derived } = useData();
  const rows = useMemo<AgingRow[]>(
    () =>
      state.customers
        .filter((c) => !c.isWalkIn)
        .map((c) => ({ c, pos: derived.receivables.byCustomer.get(c.id) }))
        .filter(({ pos }) => (pos?.balance ?? 0) > 0.5)
        .map(({ c, pos }) => ({ id: c.id, name: c.businessName, code: c.code, phone: c.phone, href: `/customers/${c.id}`, balance: pos!.balance, aging: pos!.aging, lastActivity: pos!.lastActivity })),
    [state.customers, derived.receivables],
  );
  const total = sum(rows, (r) => r.balance);
  const over90 = sum(rows, (r) => r.aging.over90);
  const over60 = sum(rows, (r) => r.aging.d61_90);

  return (
    <>
      <PageHeader title="Outstanding Balances" breadcrumbs={[{ label: "Customers", href: "/customers" }, { label: "Outstanding" }]} description="Who owes us, and for how long. Ageing uses FIFO: payments settle the oldest bills first." />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Total receivable" emphasis="danger" value={<Money value={total} decimals={0} />} hint={`${rows.length} customers`} />
        <StatCard label="61–90 days" emphasis="warning" value={<Money value={over60} decimals={0} />} hint={total ? `${((over60 / total) * 100).toFixed(1)}% of receivables` : undefined} />
        <StatCard label="Over 90 days" emphasis="danger" value={<Money value={over90} decimals={0} />} hint={total ? `${((over90 / total) * 100).toFixed(1)}% of receivables — follow up first` : undefined} />
      </div>
      <InfoNote className="mb-4">Advances (customers we owe) are not listed here; they appear as negative balances on the customers list.</InfoNote>
      <AgingTable
        rows={rows}
        exportFileName="customer-outstanding"
        action={(r) => <PaymentDialog partyType="CUSTOMER" partyId={r.id} trigger={<Button size="sm" variant="outline" className="h-7"><HandCoins /> Receive</Button>} />}
      />
    </>
  );
}
