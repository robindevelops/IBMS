"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { Money } from "@/components/shared/money";
import { formatDate } from "@/lib/domain/format";
import type { AgingBuckets } from "@/lib/domain/ledger";
import { sum } from "@/lib/domain/money";

export interface AgingRow {
  id: string;
  name: string;
  code: string;
  phone: string;
  href: string;
  balance: number;
  aging: AgingBuckets;
  lastActivity: string | null;
  extra?: ReactNode;
}

/** Outstanding balances split into age buckets (FIFO). Shared by customers and suppliers. */
export function AgingTable({ rows, exportFileName, action }: { rows: AgingRow[]; exportFileName: string; action?: (row: AgingRow) => ReactNode }) {
  const columns: Column<AgingRow>[] = [
    { id: "name", header: "Party", cell: (r) => <div><Link href={r.href} className="font-medium hover:text-primary hover:underline">{r.name}</Link><div className="text-xs text-muted-foreground">{r.code} · {r.phone}</div></div>, sortValue: (r) => r.name },
    { id: "current", header: "0–30 days", cell: (r) => <Money value={r.aging.current} decimals={0} hideZero />, sortValue: (r) => r.aging.current, align: "right", hideBelow: "md" },
    { id: "d31", header: "31–60", cell: (r) => <Money value={r.aging.d31_60} decimals={0} hideZero />, sortValue: (r) => r.aging.d31_60, align: "right", hideBelow: "md" },
    { id: "d61", header: "61–90", cell: (r) => <Money value={r.aging.d61_90} decimals={0} hideZero className="text-[oklch(0.5_0.12_60)]" />, sortValue: (r) => r.aging.d61_90, align: "right", hideBelow: "md" },
    { id: "d90", header: "90+", cell: (r) => <Money value={r.aging.over90} decimals={0} hideZero className="font-medium text-destructive" />, sortValue: (r) => r.aging.over90, align: "right" },
    { id: "balance", header: "Balance", cell: (r) => <Money value={r.balance} decimals={0} className="font-semibold" />, sortValue: (r) => r.balance, align: "right" },
    { id: "last", header: "Last activity", cell: (r) => <span className="text-xs">{formatDate(r.lastActivity)}</span>, sortValue: (r) => r.lastActivity ?? "", hideBelow: "lg" },
    ...(action ? [{ id: "action", header: "", cell: action, align: "right" as const }] : []),
  ];
  const filters: FilterDef<AgingRow>[] = [
    { id: "bucket", label: "Oldest due", options: [{ value: "d90", label: "Has 90+ days" }, { value: "d61", label: "Has 61–90 days" }, { value: "current", label: "Only current (≤30)" }], predicate: (r, v) => (v === "d90" ? r.aging.over90 > 0 : v === "d61" ? r.aging.d61_90 > 0 : r.aging.over90 === 0 && r.aging.d61_90 === 0 && r.aging.d31_60 === 0) },
  ];
  return (
    <DataTable
      data={rows}
      columns={columns}
      getRowId={(r) => r.id}
      searchText={(r) => `${r.name} ${r.code} ${r.phone}`}
      filters={filters}
      defaultSort={{ id: "balance", desc: true }}
      exportFileName={exportFileName}
      emptyTitle="No outstanding balances"
      footer={(v) => ({
        name: <span className="text-xs">{v.length} parties</span>,
        current: <Money value={sum(v, (r) => r.aging.current)} decimals={0} />,
        d31: <Money value={sum(v, (r) => r.aging.d31_60)} decimals={0} />,
        d61: <Money value={sum(v, (r) => r.aging.d61_90)} decimals={0} />,
        d90: <Money value={sum(v, (r) => r.aging.over90)} decimals={0} className="text-destructive" />,
        balance: <Money value={sum(v, (r) => r.balance)} decimals={0} className="font-bold" />,
      })}
    />
  );
}
