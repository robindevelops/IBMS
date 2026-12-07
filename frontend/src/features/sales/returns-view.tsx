"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { InfoNote } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { isWithin } from "@/lib/domain/dates";
import { formatDate, formatQty } from "@/lib/domain/format";
import { returnValue } from "@/lib/domain/ledger";
import { sum } from "@/lib/domain/money";
import type { SalesReturn } from "@/types/domain";
import { SalesReturnDialog } from "./sales-return-dialog";

export function SalesReturnsView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("all");
  const invoiceById = useMemo(() => new Map(state.salesInvoices.map((i) => [i.id, i])), [state.salesInvoices]);
  const rows = useMemo(() => state.salesReturns.filter((r) => isWithin(r.date, filter.range)), [state.salesReturns, filter.range]);

  const columns: Column<SalesReturn>[] = [
    { id: "number", header: "Return #", cell: (r) => <span className="num font-medium">{r.number}{r.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (r) => r.number },
    { id: "date", header: "Date", cell: (r) => formatDate(r.date), sortValue: (r) => r.date },
    {
      id: "invoice",
      header: "Invoice",
      cell: (r) => (
        <Link href={`/sales/invoices/${r.invoiceId}`} className="num text-primary hover:underline">
          {invoiceById.get(r.invoiceId)?.number ?? "—"}
        </Link>
      ),
      sortValue: (r) => invoiceById.get(r.invoiceId)?.number ?? "",
    },
    { id: "customer", header: "Customer", cell: (r) => invoiceById.get(r.invoiceId)?.customerName ?? derived.customerById.get(r.customerId)?.businessName, sortValue: (r) => invoiceById.get(r.invoiceId)?.customerName ?? "" },
    {
      id: "items",
      header: "Items returned",
      cell: (r) => (
        <span className="line-clamp-2 text-xs">
          {r.lines.map((l) => `${derived.productById.get(l.productId)?.name ?? "?"} × ${formatQty(l.qty)}`).join(", ")}
        </span>
      ),
      exportValue: (r) => r.lines.map((l) => `${derived.productById.get(l.productId)?.name ?? "?"} x ${l.qty}`).join("; "),
      hideBelow: "md",
    },
    { id: "reason", header: "Reason", cell: (r) => <span className="line-clamp-1 text-xs">{r.reason}</span>, exportValue: (r) => r.reason, hideBelow: "lg" },
    { id: "settlement", header: "Settlement", cell: (r) => <StatusBadge tone={r.settlement === "CASH_REFUND" ? "info" : "primary"} label={r.settlement === "CASH_REFUND" ? "Cash refund" : "Khata credit"} />, sortValue: (r) => r.settlement },
    { id: "value", header: "Value", cell: (r) => <Money value={returnValue(r)} className="font-medium" />, sortValue: (r) => returnValue(r), align: "right" },
  ];

  const filters: FilterDef<SalesReturn>[] = [
    {
      id: "settlement",
      label: "Settlement",
      options: [
        { value: "KHATA_CREDIT", label: "Khata credit" },
        { value: "CASH_REFUND", label: "Cash refund" },
      ],
      predicate: (r, v) => r.settlement === v,
    },
  ];

  return (
    <>
      <PageHeader
        title="Sales Returns"
        breadcrumbs={[{ label: "Sales", href: "/sales" }, { label: "Sales Returns" }]}
        description="Goods returned by customers. Each return puts stock back and credits the khata or refunds cash."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <SalesReturnDialog
              trigger={
                <Button size="sm" className="h-8">
                  <Plus /> New return
                </Button>
              }
            />
          </>
        }
      />
      <InfoNote className="mb-4">
        Returns are limited to the quantity sold on the original invoice. Returned goods go back to sellable stock; damaged goods should then be moved out with a stock adjustment (reason: damage) so they are not sold again.
      </InfoNote>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        searchText={(r) => `${r.number} ${invoiceById.get(r.invoiceId)?.number ?? ""} ${invoiceById.get(r.invoiceId)?.customerName ?? ""} ${r.reason}`}
        searchPlaceholder="Search return #, invoice # or customer…"
        filters={filters}
        defaultSort={{ id: "date", desc: true }}
        exportFileName="sales-returns"
        emptyTitle="No returns in this period"
        footer={(visible) => ({ number: <span className="text-xs">{visible.length} returns</span>, value: <Money value={sum(visible, returnValue)} className="font-semibold" /> })}
      />
    </>
  );
}
