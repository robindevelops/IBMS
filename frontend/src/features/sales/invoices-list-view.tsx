"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { invoiceRow, type InvoiceRow } from "@/lib/data/selectors";
import { isWithin } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { sum } from "@/lib/domain/money";

export function InvoicesListView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");

  const rows = useMemo(
    () =>
      state.salesInvoices
        .filter((i) => isWithin(i.date, filter.range))
        .map((i) => invoiceRow(i, derived)),
    [state.salesInvoices, derived, filter.range],
  );
  const posted = rows.filter((r) => r.invoice.status === "POSTED");

  const columns: Column<InvoiceRow>[] = [
    {
      id: "number",
      header: "Invoice",
      cell: (r) => (
        <div>
          <span className="num font-medium text-primary">{r.invoice.number}</span>
          {r.invoice.createdInSession && <DemoBadge className="ms-2" />}
          {r.invoice.kind === "MACHINE_SERVICE" && <span className="ms-2 text-xs text-muted-foreground">Machine</span>}
        </div>
      ),
      sortValue: (r) => r.invoice.number,
    },
    { id: "date", header: "Date", cell: (r) => formatDate(r.invoice.date), sortValue: (r) => r.invoice.date },
    { id: "customer", header: "Customer", cell: (r) => <span className="line-clamp-1">{r.invoice.customerName}</span>, sortValue: (r) => r.invoice.customerName },
    { id: "items", header: "Items", cell: (r) => r.invoice.lines.length, sortValue: (r) => r.invoice.lines.length, align: "right", hideBelow: "lg" },
    { id: "total", header: "Total", cell: (r) => <Money value={r.total} className="font-medium" />, sortValue: (r) => r.total, align: "right" },
    { id: "paid", header: "Settled", cell: (r) => <Money value={r.paid} hideZero />, sortValue: (r) => r.paid, align: "right", hideBelow: "md" },
    { id: "outstanding", header: "Outstanding", cell: (r) => <Money value={r.outstanding} hideZero className={r.outstanding > 0 ? "text-destructive" : ""} />, sortValue: (r) => r.outstanding, align: "right" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.paymentState} />, sortValue: (r) => r.paymentState },
    { id: "salesperson", header: "Salesperson", cell: (r) => derived.employeeById.get(r.invoice.salespersonId)?.name ?? "—", sortValue: (r) => derived.employeeById.get(r.invoice.salespersonId)?.name ?? "", hideBelow: "lg" },
  ];

  const filters: FilterDef<InvoiceRow>[] = [
    {
      id: "state",
      label: "Payment",
      options: [
        { value: "PAID", label: "Paid" },
        { value: "PARTIAL", label: "Partially paid" },
        { value: "UNPAID", label: "Unpaid" },
        { value: "CANCELLED", label: "Cancelled" },
      ],
      predicate: (r, v) => r.paymentState === v,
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
    {
      id: "customerType",
      label: "Customer",
      options: [
        { value: "walkin", label: "Walk-in" },
        { value: "khata", label: "Khata customers" },
      ],
      predicate: (r, v) => (v === "walkin") === (r.invoice.customerId === "cus-walkin"),
    },
    {
      id: "salesperson",
      label: "Salesperson",
      options: state.employees.filter((e) => e.department === "SALES" || e.department === "MANAGEMENT").map((e) => ({ value: e.id, label: e.name })),
      predicate: (r, v) => r.invoice.salespersonId === v,
    },
  ];

  return (
    <>
      <PageHeader
        title="All Invoices"
        breadcrumbs={[{ label: "Sales", href: "/sales" }, { label: "All Invoices" }]}
        description="Every sales and machine-service invoice. Cancelled invoices stay listed for audit."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button asChild size="sm" className="h-8">
              <Link href="/sales/new">
                <Plus /> New sale
              </Link>
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Posted invoices" value={posted.length} hint={`${rows.length - posted.length} cancelled`} />
        <StatCard label="Invoiced amount" value={<Money value={sum(posted, (r) => r.total)} decimals={0} />} emphasis="primary" />
        <StatCard label="Settled" value={<Money value={sum(posted, (r) => r.paid)} decimals={0} />} emphasis="success" />
        <StatCard label="Still outstanding" value={<Money value={sum(posted, (r) => r.outstanding)} decimals={0} />} emphasis="danger" hint="From invoices in this period" />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.invoice.id}
        searchText={(r) => `${r.invoice.number} ${r.invoice.customerName} ${r.invoice.lines.map((l) => l.description).join(" ")}`}
        searchPlaceholder="Search invoice #, customer or item…"
        filters={filters}
        defaultSort={{ id: "number", desc: true }}
        rowHref={(r) => `/sales/invoices/${r.invoice.id}`}
        rowClassName={(r) => (r.invoice.status === "CANCELLED" ? "text-muted-foreground line-through decoration-muted-foreground/40" : undefined)}
        exportFileName="sales-invoices"
        emptyTitle="No invoices in this period"
        emptyDescription="Try a wider date range, or create a new sale."
        footer={(visible) => {
          const live = visible.filter((r) => r.invoice.status === "POSTED");
          return {
            number: <span className="text-xs">{live.length} posted shown</span>,
            total: <Money value={sum(live, (r) => r.total)} className="font-semibold" />,
            paid: <Money value={sum(live, (r) => r.paid)} />,
            outstanding: <Money value={sum(live, (r) => r.outstanding)} className="font-semibold text-destructive" />,
          };
        }}
      />
    </>
  );
}
