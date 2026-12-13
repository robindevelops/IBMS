"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { FutureFeatureButton } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { formatDate } from "@/lib/domain/format";
import { customerAccountSummary } from "@/lib/domain/finance";
import { round2, sum } from "@/lib/domain/money";
import { PARTY_TYPE_LABELS } from "@/lib/domain/parties";
import type { Customer, PartyType } from "@/types/domain";

interface Row {
  customer: Customer;
  balance: number;
  over90: number;
  lastActivity: string | null;
  billed: number;
  received: number;
}

export function CustomersListView() {
  const { state, derived } = useData();
  const rows = useMemo<Row[]>(
    () =>
      state.customers
        .filter((c) => !c.isWalkIn)
        .map((c) => {
          const pos = derived.receivables.byCustomer.get(c.id);
          const acc = customerAccountSummary(state, c.id);
          return { customer: c, balance: pos?.balance ?? 0, over90: pos?.aging.over90 ?? 0, lastActivity: pos?.lastActivity ?? null, billed: acc.billed, received: round2(acc.received - acc.refunds) };
        }),
    [state, derived.receivables],
  );
  const owing = rows.filter((r) => r.balance > 0);
  const overLimit = rows.filter((r) => r.customer.creditLimit > 0 && r.balance > r.customer.creditLimit);

  const columns: Column<Row>[] = [
    {
      id: "name",
      header: "Customer",
      cell: (r) => (
        <div>
          <div className="font-medium">{r.customer.businessName}</div>
          <div className="text-xs text-muted-foreground">{r.customer.code} · {r.customer.name}</div>
        </div>
      ),
      sortValue: (r) => r.customer.businessName,
    },
    { id: "phone", header: "Phone", cell: (r) => <span className="num text-xs">{r.customer.phone}</span>, sortValue: (r) => r.customer.phone, hideBelow: "md" },
    { id: "city", header: "City", cell: (r) => r.customer.city, sortValue: (r) => r.customer.city, hideBelow: "lg" },
    { id: "type", header: "Type", cell: (r) => <span className="text-xs">{PARTY_TYPE_LABELS[r.customer.type]}</span>, sortValue: (r) => r.customer.type, hideBelow: "lg" },
    { id: "billed", header: "Total billed", cell: (r) => <Money value={r.billed} decimals={0} hideZero />, sortValue: (r) => r.billed, align: "right", hideBelow: "md" },
    { id: "received", header: "Received", cell: (r) => <Money value={r.received} decimals={0} hideZero className="text-success" />, sortValue: (r) => r.received, align: "right", hideBelow: "md" },
    { id: "limit", header: "Credit limit", cell: (r) => <Money value={r.customer.creditLimit} decimals={0} hideZero />, sortValue: (r) => r.customer.creditLimit, align: "right", hideBelow: "lg" },
    {
      id: "balance",
      header: "Balance due",
      cell: (r) => (
        <div>
          <Money value={r.balance} className={r.balance > 0 ? "font-semibold text-destructive" : r.balance < 0 ? "font-medium text-success" : "text-muted-foreground"} />
          {r.balance < 0 && <div className="text-[11px] text-success">advance</div>}
          {r.over90 > 0 && <div className="text-[11px] text-destructive">Rs {Math.round(r.over90).toLocaleString("en-US")} over 90 days</div>}
        </div>
      ),
      sortValue: (r) => r.balance,
      align: "right",
    },
    { id: "last", header: "Last activity", cell: (r) => <span className="text-xs">{formatDate(r.lastActivity)}</span>, sortValue: (r) => r.lastActivity ?? "", hideBelow: "lg" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.customer.status} />, sortValue: (r) => r.customer.status },
  ];

  const filters: FilterDef<Row>[] = [
    { id: "type", label: "Type", options: (Object.keys(PARTY_TYPE_LABELS) as PartyType[]).map((t) => ({ value: t, label: PARTY_TYPE_LABELS[t] })), predicate: (r, v) => r.customer.type === v },
    { id: "balance", label: "Balance", options: [{ value: "owes", label: "Owes us" }, { value: "advance", label: "Has advance" }, { value: "clear", label: "Settled" }, { value: "over", label: "Over credit limit" }, { value: "old", label: "Has 90+ day dues" }], predicate: (r, v) => (v === "owes" ? r.balance > 0 : v === "advance" ? r.balance < 0 : v === "clear" ? r.balance === 0 : v === "over" ? r.customer.creditLimit > 0 && r.balance > r.customer.creditLimit : r.over90 > 0) },
    { id: "status", label: "Status", options: [{ value: "ACTIVE", label: "Active" }, { value: "ON_HOLD", label: "On hold" }, { value: "INACTIVE", label: "Inactive" }], predicate: (r, v) => r.customer.status === v },
  ];

  return (
    <>
      <PageHeader
        title="Customer Khata"
        description="Every customer's account: what we billed, what they paid and what they still owe. Open a customer to see their full khata."
        actions={
          <>
            <FutureFeatureButton feature="Importing customers and opening balances from Excel">
              <Upload /> Import
            </FutureFeatureButton>
            <Button asChild size="sm" className="h-8">
              <Link href="/customers/new"><Plus /> Add customer</Link>
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Customers" value={rows.length} hint={`${rows.filter((r) => r.customer.status === "ACTIVE").length} active`} />
        <StatCard label="Total receivable" emphasis="danger" value={<Money value={sum(owing, (r) => r.balance)} decimals={0} />} hint={`${owing.length} customers owe us`} href="/customers/outstanding" />
        <StatCard label="Over 90 days" emphasis="warning" value={<Money value={sum(rows, (r) => r.over90)} decimals={0} />} hint="Oldest dues, FIFO" href="/customers/outstanding" />
        <StatCard label="Over credit limit" value={overLimit.length} hint="Customers above their limit" />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.customer.id}
        searchText={(r) => `${r.customer.businessName} ${r.customer.name} ${r.customer.phone} ${r.customer.code} ${r.customer.city}`}
        searchPlaceholder="Search name, phone, code or city…"
        filters={filters}
        defaultSort={{ id: "balance", desc: true }}
        rowHref={(r) => `/customers/${r.customer.id}`}
        exportFileName="customers"
        footer={(visible) => ({ name: <span className="text-xs">{visible.length} customers</span>, billed: <Money value={sum(visible, (r) => r.billed)} decimals={0} />, received: <Money value={sum(visible, (r) => r.received)} decimals={0} />, balance: <Money value={sum(visible, (r) => r.balance)} className="font-semibold" /> })}
      />
    </>
  );
}
