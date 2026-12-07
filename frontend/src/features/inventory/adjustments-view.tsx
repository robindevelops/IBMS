"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Check, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { ConfirmationDialog, InfoNote } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { UNIT_LABELS, formatDate, formatQty } from "@/lib/domain/format";
import type { StockAdjustment } from "@/types/domain";
import { AdjustmentDialog } from "./adjustment-dialog";
import { ADJUSTMENT_REASON_LABELS } from "./movement-labels";

export function AdjustmentsView() {
  const { state, derived, actions } = useData();
  const pending = state.adjustments.filter((a) => a.status === "PENDING_APPROVAL");
  const value = (a: StockAdjustment) => a.lines.reduce((s, l) => s + l.qty * (derived.productById.get(l.productId)?.avgCost ?? 0), 0);
  const rows = useMemo(() => [...state.adjustments], [state.adjustments]);

  const decide = (a: StockAdjustment, approve: boolean) => {
    if (approve) {
      // Re-check stock at approval time: it may have been sold since the request.
      for (const l of a.lines) {
        if (l.qty >= 0) continue;
        const available = derived.stockByWarehouse.get(`${l.productId}|${a.warehouseId}`)?.qty ?? 0;
        if (available + l.qty < 0) {
          toast.error("Cannot approve: not enough stock", { description: `${derived.productById.get(l.productId)?.name}: only ${formatQty(available)} left in ${derived.warehouseById.get(a.warehouseId)?.name}.` });
          return;
        }
      }
    }
    actions.decideAdjustment(a.id, approve);
    toast.success(approve ? `${a.number} approved (demo)` : `${a.number} rejected (demo)`, { description: approve ? "Stock and the stock-loss account were updated in this browser session." : "No stock was changed." });
  };

  const columns: Column<StockAdjustment>[] = [
    { id: "number", header: "Adjustment", cell: (a) => <span className="num font-medium">{a.number}{a.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (a) => a.number },
    { id: "date", header: "Date", cell: (a) => formatDate(a.date), sortValue: (a) => a.date },
    {
      id: "product",
      header: "Product",
      cell: (a) =>
        a.lines.map((l) => {
          const p = derived.productById.get(l.productId);
          return (
            <div key={l.productId}>
              <Link href={`/inventory/products/${l.productId}`} className="font-medium hover:text-primary hover:underline">{p?.name}</Link>
            </div>
          );
        }),
      exportValue: (a) => a.lines.map((l) => derived.productById.get(l.productId)?.name).join("; "),
      sortValue: (a) => derived.productById.get(a.lines[0]?.productId ?? "")?.name ?? "",
    },
    {
      id: "qty",
      header: "Qty",
      cell: (a) =>
        a.lines.map((l) => (
          <div key={l.productId} className={l.qty > 0 ? "num text-success" : "num text-destructive"}>
            {l.qty > 0 ? "+" : ""}
            {formatQty(l.qty)} {UNIT_LABELS[derived.productById.get(l.productId)?.stockUnit ?? "PCS"]}
          </div>
        )),
      exportValue: (a) => a.lines.map((l) => l.qty).join("; "),
      align: "right",
    },
    { id: "value", header: "Value", cell: (a) => <Money value={value(a)} decimals={0} colorize />, sortValue: value, align: "right", hideBelow: "md" },
    { id: "reason", header: "Reason", cell: (a) => <div><div className="text-xs font-medium">{ADJUSTMENT_REASON_LABELS[a.reason]}</div><div className="line-clamp-1 text-xs text-muted-foreground">{a.notes}</div></div>, sortValue: (a) => a.reason, exportValue: (a) => `${ADJUSTMENT_REASON_LABELS[a.reason]}: ${a.notes}`, hideBelow: "md" },
    { id: "by", header: "Requested by", cell: (a) => derived.employeeById.get(a.requestedBy)?.name, sortValue: (a) => derived.employeeById.get(a.requestedBy)?.name ?? "", hideBelow: "lg" },
    { id: "status", header: "Status", cell: (a) => <StatusBadge status={a.status} />, sortValue: (a) => a.status },
    {
      id: "actions",
      header: "",
      cell: (a) =>
        a.status === "PENDING_APPROVAL" ? (
          <div className="flex justify-end gap-1">
            <ConfirmationDialog
              trigger={<Button size="sm" variant="outline" className="h-7"><Check /> Approve</Button>}
              title={`Approve ${a.number}?`}
              description={<>Stock will change by the quantities shown and <strong>Rs {Math.abs(Math.round(value(a))).toLocaleString("en-US")}</strong> will be {value(a) < 0 ? "written off as stock loss" : "added to inventory"}. Approved adjustments cannot be edited.</>}
              confirmLabel="Approve"
              onConfirm={() => decide(a, true)}
            />
            <ConfirmationDialog
              trigger={<Button size="sm" variant="ghost" className="h-7 text-destructive hover:text-destructive"><X /> Reject</Button>}
              title={`Reject ${a.number}?`}
              description="The request stays on record as rejected. Stock is not changed."
              confirmLabel="Reject"
              destructive
              onConfirm={() => decide(a, false)}
            />
          </div>
        ) : null,
      align: "right",
    },
  ];

  const filters: FilterDef<StockAdjustment>[] = [
    { id: "status", label: "Status", options: [{ value: "PENDING_APPROVAL", label: "Pending approval" }, { value: "POSTED", label: "Approved" }, { value: "REJECTED", label: "Rejected" }], predicate: (a, v) => a.status === v },
    { id: "reason", label: "Reason", options: Object.entries(ADJUSTMENT_REASON_LABELS).map(([value, label]) => ({ value, label })), predicate: (a, v) => a.reason === v },
  ];

  return (
    <>
      <PageHeader
        title="Stock Adjustments"
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Stock Adjustments" }]}
        description="Corrections for damage, wastage and count differences. Each needs the owner's approval before stock changes."
        meta={pending.length > 0 ? <StatusBadge tone="warning" label={`${pending.length} pending`} /> : undefined}
        actions={
          <AdjustmentDialog
            trigger={
              <Button size="sm" className="h-8">
                <Plus /> New adjustment
              </Button>
            }
          />
        }
      />
      <InfoNote className="mb-4">You are signed in as the owner (demo), so you can approve requests here. In the real system, the person who requested an adjustment cannot approve it.</InfoNote>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(a) => a.id}
        searchText={(a) => `${a.number} ${a.lines.map((l) => derived.productById.get(l.productId)?.name).join(" ")} ${a.notes}`}
        searchPlaceholder="Search adjustment # or product…"
        filters={filters}
        defaultSort={{ id: "date", desc: true }}
        exportFileName="stock-adjustments"
        emptyTitle="No adjustments yet"
      />
    </>
  );
}
