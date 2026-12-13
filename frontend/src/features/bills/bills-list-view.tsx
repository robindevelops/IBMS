"use client";

import Link from "next/link";
import { useMemo } from "react";
import { BookUser } from "lucide-react";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { InfoNote } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { isWithin } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { sum } from "@/lib/domain/money";
import { BillStatusBadge, billRow, type BillRow } from "./bill-rows";

/**
 * The bill register: every customer bill on record with its payment position.
 * This is a record view, not an invoice-making screen.
 */
export function BillsListView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_year");

  const rows = useMemo(
    () => state.salesInvoices.filter((i) => i.status !== "DRAFT" && isWithin(i.date, filter.range)).map((i) => billRow(state, derived, i)),
    [state, derived, filter.range],
  );
  const live = rows.filter((r) => r.state !== "CANCELLED");
  const pendingRows = live.filter((r) => r.pending > 0);

  const columns: Column<BillRow>[] = [
    {
      id: "number",
      header: "Bill no.",
      cell: (r) => (
        <div>
          <span className="num font-medium text-primary">
            {r.invoice.number}
            {r.invoice.createdInSession && <DemoBadge className="ms-2" />}
          </span>
          <div className="text-xs text-muted-foreground xl:hidden">{formatDate(r.invoice.date)}</div>
        </div>
      ),
      sortValue: (r) => r.invoice.number,
    },
    { id: "date", header: "Date", cell: (r) => formatDate(r.invoice.date), sortValue: (r) => r.invoice.date, hideBelow: "xl" },
    {
      id: "customer",
      header: "Customer",
      cell: (r) =>
        r.customer && !r.customer.isWalkIn ? (
          <div className="min-w-0">
            <div className="line-clamp-1 font-medium">{r.invoice.customerName}</div>
            <Link href={`/customers/${r.customer.id}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary hover:underline">
              <BookUser className="size-3" /> Open khata
            </Link>
          </div>
        ) : (
          <div>
            <div className="line-clamp-1">{r.invoice.customerName}</div>
            <div className="text-xs text-muted-foreground">Walk-in, no khata</div>
          </div>
        ),
      sortValue: (r) => r.invoice.customerName,
      exportValue: (r) => r.invoice.customerName,
    },
    { id: "total", header: "Bill amount", cell: (r) => <Money value={r.total} className="font-medium" />, sortValue: (r) => r.total, align: "right" },
    { id: "paid", header: "Paid", cell: (r) => <Money value={r.paid} hideZero className="text-success" />, sortValue: (r) => r.paid, align: "right", hideBelow: "xl" },
    { id: "returned", header: "Returns", cell: (r) => <Money value={r.returned} hideZero className="text-muted-foreground" />, sortValue: (r) => r.returned, align: "right", hideBelow: "xl" },
    { id: "pending", header: "Pending", cell: (r) => <Money value={r.pending} hideZero className={r.pending > 0 ? "font-semibold text-destructive" : ""} />, sortValue: (r) => r.pending, align: "right" },
    { id: "status", header: "Status", cell: (r) => <BillStatusBadge state={r.state} />, sortValue: (r) => r.state, exportValue: (r) => r.state },
  ];

  const filters: FilterDef<BillRow>[] = [
    {
      id: "status",
      label: "Payment",
      options: [
        { value: "PAID", label: "Paid" },
        { value: "PARTIAL", label: "Partially paid" },
        { value: "PENDING", label: "Pending" },
        { value: "CANCELLED", label: "Cancelled" },
      ],
      predicate: (r, v) => r.state === v,
    },
    {
      id: "customerType",
      label: "Customer",
      options: [
        { value: "khata", label: "Khata customers" },
        { value: "walkin", label: "Walk-in" },
      ],
      predicate: (r, v) => (v === "walkin") === !!r.customer?.isWalkIn,
    },
    {
      id: "kind",
      label: "Type",
      options: [
        { value: "GOODS", label: "Goods" },
        { value: "MACHINE_SERVICE", label: "Machine service" },
      ],
      predicate: (r, v) => r.invoice.kind === v,
    },
  ];

  return (
    <>
      <PageHeader
        title="Bills"
        description="Every customer bill on record: what was billed, what has been paid and what is still pending."
        actions={<DateRangePicker value={filter} onChange={setFilter} />}
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Bills recorded" value={live.length.toLocaleString("en-US")} hint={rows.length > live.length ? `${rows.length - live.length} cancelled, not counted` : "In the selected period"} />
        <StatCard label="Billed amount" emphasis="primary" value={<Money value={sum(live, (r) => r.total)} decimals={0} />} hint="Full bill value incl. tax" />
        <StatCard label="Paid against these bills" emphasis="success" value={<Money value={sum(live, (r) => r.paid)} decimals={0} />} hint={sum(live, (r) => r.returned) > 0 ? `Plus Rs ${Math.round(sum(live, (r) => r.returned)).toLocaleString("en-US")} settled by returns` : undefined} />
        <StatCard label="Still pending" emphasis="danger" value={<Money value={sum(live, (r) => r.pending)} decimals={0} />} hint={`${pendingRows.length} bills not fully paid`} href="/customers/outstanding" />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.invoice.id}
        searchText={(r) => `${r.invoice.number} ${r.invoice.customerName} ${r.customer?.name ?? ""} ${r.customer?.phone ?? ""} ${r.customer?.code ?? ""}`}
        searchPlaceholder="Search customer name, phone or bill no.…"
        filters={filters}
        defaultSort={{ id: "number", desc: true }}
        rowHref={(r) => `/bills/${r.invoice.id}`}
        rowClassName={(r) => (r.state === "CANCELLED" ? "text-muted-foreground line-through decoration-muted-foreground/40" : undefined)}
        exportFileName="bills"
        emptyTitle="No bills in this period"
        emptyDescription="Try a wider date range, such as All time."
        footer={(visible) => {
          const v = visible.filter((r) => r.state !== "CANCELLED");
          return {
            number: <span className="text-xs">{v.length} bills shown</span>,
            total: <Money value={sum(v, (r) => r.total)} className="font-semibold" />,
            paid: <Money value={sum(v, (r) => r.paid)} />,
            returned: <Money value={sum(v, (r) => r.returned)} hideZero />,
            pending: <Money value={sum(v, (r) => r.pending)} className="font-semibold text-destructive" />,
          };
        }}
      />
      <InfoNote className="mt-4">
        How &ldquo;Paid&rdquo; is worked out: money taken with a bill counts against that bill. Payments made later on account clear the customer&apos;s oldest pending bills first. A customer&apos;s total pending can also include an opening balance from before these records, so it can be higher than the sum of their pending bills.
      </InfoNote>
    </>
  );
}
