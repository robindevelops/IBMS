"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Ban, Banknote, Plus, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PaymentDialog } from "@/components/business/payment-dialog";
import { RankingChart, TrendChart } from "@/components/charts/charts";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { ConfirmationDialog, DetailList, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { EmptyState, RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { monthlySeries, purchaseRow } from "@/lib/data/selectors";
import { isWithin } from "@/lib/domain/dates";
import { PAYMENT_METHOD_LABELS, UNIT_LABELS, formatDate, formatQty } from "@/lib/domain/format";
import { landedUnitCost, purchaseLineTotal, purchaseTotals } from "@/lib/domain/invoice";
import { returnValue } from "@/lib/domain/ledger";
import { round2, sum } from "@/lib/domain/money";
import type { PurchaseReturn } from "@/types/domain";
import { PurchaseReturnDialog } from "./purchase-return-dialog";

type BillRow = ReturnType<typeof purchaseRow>;

export function PurchasesOverviewView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const range = filter.range;
  const bills = useMemo(() => state.purchases.filter((p) => p.status === "POSTED" && isWithin(p.date, range)).map((p) => purchaseRow(p, derived)), [state.purchases, range, derived]);
  const monthly = useMemo(() => monthlySeries(state, derived, range.to, 6), [state, derived, range.to]);
  const paidOut = sum(state.payments.filter((p) => p.partyType === "SUPPLIER" && p.direction === "DISBURSEMENT" && isWithin(p.date, range)), (p) => p.amount);
  const openPOs = state.purchaseOrders.filter((o) => o.status === "DRAFT" || o.status === "SENT" || o.status === "PARTIALLY_RECEIVED");
  const bySupplier = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of bills) m.set(b.purchase.supplierId, (m.get(b.purchase.supplierId) ?? 0) + b.total);
    return [...m.entries()].map(([id, value]) => ({ name: derived.supplierById.get(id)?.businessName ?? id, value: round2(value) })).sort((a, b) => b.value - a.value).slice(0, 8);
  }, [bills, derived.supplierById]);

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Buying from suppliers: bills, payments and open purchase orders."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button asChild size="sm" className="h-8"><Link href="/purchases/new"><Plus /> New purchase</Link></Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Purchases in period" emphasis="primary" value={<Money value={sum(bills, (b) => b.total)} decimals={0} />} hint={`${bills.length} bills incl. freight`} href="/purchases/bills" />
        <StatCard label="Paid to suppliers" value={<Money value={paidOut} decimals={0} />} hint="In period, all methods" />
        <StatCard label="Total payable now" emphasis="warning" value={<Money value={derived.payables.total} decimals={0} />} href="/suppliers/outstanding" />
        <StatCard label="Open purchase orders" value={openPOs.length} hint="Draft, sent or partly received" href="/purchases/orders" />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SectionCard title="Purchases by month">
          <TrendChart data={monthly} xKey="month" series={[{ key: "purchases", label: "Purchases" }, { key: "revenue", label: "Sales revenue", type: "line", color: "var(--chart-3)" }]} />
        </SectionCard>
        <SectionCard title="Top suppliers in period">
          {bySupplier.length ? <RankingChart data={bySupplier} /> : <EmptyState title="No purchases in this period" />}
        </SectionCard>
      </div>
      <SectionCard title="Latest bills" className="mt-4" contentClassName="p-0" action={<Button asChild variant="ghost" size="sm"><Link href="/purchases/bills">All bills <ArrowRight /></Link></Button>}>
        <BillsTable rows={[...state.purchases].sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number)).slice(0, 8).map((p) => purchaseRow(p, derived))} />
      </SectionCard>
    </>
  );
}

function BillsTable({ rows }: { rows: BillRow[] }) {
  const { derived } = useData();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="ps-4">Bill</TableHead>
          <TableHead>Date</TableHead>
          <TableHead>Supplier</TableHead>
          <TableHead className="text-end">Total</TableHead>
          <TableHead className="pe-4">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.purchase.id}>
            <TableCell className="ps-4"><Link href={`/purchases/${r.purchase.id}`} className="num font-medium text-primary hover:underline">{r.purchase.number}</Link></TableCell>
            <TableCell className="text-xs">{formatDate(r.purchase.date)}</TableCell>
            <TableCell>{derived.supplierById.get(r.purchase.supplierId)?.businessName}</TableCell>
            <TableCell className="text-end"><Money value={r.total} /></TableCell>
            <TableCell className="pe-4"><StatusBadge status={r.paymentState} /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function PurchaseBillsView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const rows = useMemo(() => state.purchases.filter((p) => isWithin(p.date, filter.range)).map((p) => purchaseRow(p, derived)), [state.purchases, filter.range, derived]);
  const columns: Column<BillRow>[] = [
    { id: "number", header: "Bill", cell: (r) => <div><span className="num font-medium text-primary">{r.purchase.number}</span>{r.purchase.createdInSession && <DemoBadge className="ms-2" />}<div className="text-xs text-muted-foreground">Supplier # {r.purchase.supplierBillNo}</div></div>, sortValue: (r) => r.purchase.number },
    { id: "date", header: "Date", cell: (r) => formatDate(r.purchase.date), sortValue: (r) => r.purchase.date },
    { id: "supplier", header: "Supplier", cell: (r) => derived.supplierById.get(r.purchase.supplierId)?.businessName, sortValue: (r) => derived.supplierById.get(r.purchase.supplierId)?.businessName ?? "" },
    { id: "items", header: "Items", cell: (r) => r.purchase.lines.length, sortValue: (r) => r.purchase.lines.length, align: "right", hideBelow: "lg" },
    { id: "freight", header: "Freight", cell: (r) => <Money value={r.purchase.freight} decimals={0} hideZero />, sortValue: (r) => r.purchase.freight, align: "right", hideBelow: "lg" },
    { id: "total", header: "Total", cell: (r) => <Money value={r.total} className="font-medium" />, sortValue: (r) => r.total, align: "right" },
    { id: "outstanding", header: "Unpaid", cell: (r) => <Money value={r.outstanding} hideZero />, sortValue: (r) => r.outstanding, align: "right", hideBelow: "md" },
    { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.paymentState} />, sortValue: (r) => r.paymentState },
  ];
  const filters: FilterDef<BillRow>[] = [
    { id: "supplier", label: "Supplier", options: state.suppliers.map((s) => ({ value: s.id, label: s.businessName })), predicate: (r, v) => r.purchase.supplierId === v },
    { id: "state", label: "Payment", options: [{ value: "PAID", label: "Paid" }, { value: "PARTIAL", label: "Partially paid" }, { value: "UNPAID", label: "Unpaid" }, { value: "CANCELLED", label: "Cancelled" }], predicate: (r, v) => r.paymentState === v },
  ];
  const live = rows.filter((r) => r.purchase.status === "POSTED");
  return (
    <>
      <PageHeader
        title="All Purchases"
        breadcrumbs={[{ label: "Purchases", href: "/purchases" }, { label: "All Purchases" }]}
        description="Supplier bills received. Cancelled bills stay listed for audit."
        actions={<><DateRangePicker value={filter} onChange={setFilter} /><Button asChild size="sm" className="h-8"><Link href="/purchases/new"><Plus /> New purchase</Link></Button></>}
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Bills" value={live.length} />
        <StatCard label="Purchased" emphasis="primary" value={<Money value={sum(live, (r) => r.total)} decimals={0} />} />
        <StatCard label="Still unpaid" emphasis="warning" value={<Money value={sum(live, (r) => r.outstanding)} decimals={0} />} hint="From bills in this period" />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => r.purchase.id}
        searchText={(r) => `${r.purchase.number} ${r.purchase.supplierBillNo} ${derived.supplierById.get(r.purchase.supplierId)?.businessName ?? ""}`}
        filters={filters}
        defaultSort={{ id: "number", desc: true }}
        rowHref={(r) => `/purchases/${r.purchase.id}`}
        rowClassName={(r) => (r.purchase.status === "CANCELLED" ? "text-muted-foreground line-through decoration-muted-foreground/40" : undefined)}
        exportFileName="purchase-bills"
        emptyTitle="No purchases in this period"
        footer={(v) => { const l = v.filter((r) => r.purchase.status === "POSTED"); return { number: <span className="text-xs">{l.length} bills</span>, total: <Money value={sum(l, (r) => r.total)} className="font-semibold" />, outstanding: <Money value={sum(l, (r) => r.outstanding)} /> }; }}
      />
    </>
  );
}

export function PurchaseDetailView({ id }: { id: string }) {
  const { state, derived, actions } = useData();
  const purchase = state.purchases.find((p) => p.id === id);
  if (!purchase) return <RecordNotFound entity="Purchase bill" backHref="/purchases/bills" backLabel="Back to purchases" />;
  const row = purchaseRow(purchase, derived);
  const supplier = derived.supplierById.get(purchase.supplierId);
  const totals = purchaseTotals(purchase);
  const payments = state.payments.filter((p) => p.documentId === purchase.id && p.partyType === "SUPPLIER");
  const returns = state.purchaseReturns.filter((r) => r.purchaseId === purchase.id);
  const journal = derived.journal.filter((j) => j.sourceId === purchase.id);
  const isPosted = purchase.status === "POSTED";
  // Cancelling is blocked once goods from this bill have been sold or returned (stock would go negative).
  const blockers = purchase.lines.filter((l) => (derived.stockByWarehouse.get(`${l.productId}|${purchase.warehouseId}`)?.qty ?? 0) < l.qty);

  return (
    <>
      <PageHeader
        title={purchase.number}
        breadcrumbs={[{ label: "Purchases", href: "/purchases" }, { label: "All Purchases", href: "/purchases/bills" }, { label: purchase.number }]}
        description={`${supplier?.businessName ?? ""} · supplier bill ${purchase.supplierBillNo} · ${formatDate(purchase.date)}`}
        meta={<><StatusBadge status={purchase.status} />{isPosted && <StatusBadge status={row.paymentState} />}{purchase.createdInSession ? <DemoBadge /> : <StatusBadge tone="neutral" label="Sample data" />}</>}
        actions={
          isPosted ? (
            <>
              <PurchaseReturnDialog purchaseId={purchase.id} trigger={<Button variant="outline" size="sm"><Undo2 /> Return to supplier</Button>} />
              {supplier && row.outstanding > 0 && <PaymentDialog partyType="SUPPLIER" partyId={supplier.id} documentId={purchase.id} defaultAmount={Math.round(row.outstanding)} trigger={<Button variant="outline" size="sm"><Banknote /> Pay</Button>} />}
              <ConfirmationDialog
                trigger={<Button variant="outline" size="sm" className="text-destructive hover:text-destructive" disabled={blockers.length > 0 || returns.length > 0} title={blockers.length ? "Some goods from this bill are already sold" : undefined}><Ban /> Cancel bill</Button>}
                title={`Cancel ${purchase.number}?`}
                description="Stock from this bill is removed and the supplier balance is reversed. The bill stays on record marked cancelled. This cannot be undone."
                confirmLabel="Cancel bill"
                destructive
                requireReason
                onConfirm={(reason) => {
                  actions.cancelPurchase(purchase.id, reason);
                  toast.success(`${purchase.number} cancelled (demo)`);
                }}
              />
            </>
          ) : undefined
        }
      />
      {purchase.status === "CANCELLED" && <InfoNote tone="warning" className="mb-4">Cancelled. Reason: <strong>{purchase.cancelReason || "not recorded"}</strong>.</InfoNote>}
      {isPosted && (blockers.length > 0 || returns.length > 0) && <InfoNote className="mb-4">This bill can no longer be cancelled because {returns.length ? "it has a return recorded" : "some of its goods have already been sold"}. Use a purchase return instead.</InfoNote>}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <SectionCard title="Items received" contentClassName="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Item</TableHead>
                  <TableHead className="text-end">Qty</TableHead>
                  <TableHead className="text-end">Rate</TableHead>
                  <TableHead className="text-end">Amount</TableHead>
                  <TableHead className="pe-4 text-end">Landed cost / unit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchase.lines.map((l) => {
                  const p = derived.productById.get(l.productId);
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="ps-4"><Link href={`/inventory/products/${l.productId}`} className="font-medium hover:text-primary hover:underline">{p?.name}</Link></TableCell>
                      <TableCell className="text-end"><Qty value={l.qty} unit={p ? UNIT_LABELS[p.stockUnit] : ""} weightKg={l.weightKg} /></TableCell>
                      <TableCell className="text-end"><Money value={l.unitPrice} />{l.priceBasis === "KG" && <span className="text-xs text-muted-foreground">/kg</span>}</TableCell>
                      <TableCell className="text-end"><Money value={purchaseLineTotal(l)} /></TableCell>
                      <TableCell className="pe-4 text-end"><Money value={landedUnitCost(purchase, l)} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              <TableFooter className="bg-muted/40">
                <TableRow><TableCell className="ps-4" colSpan={3}>Goods</TableCell><TableCell className="text-end"><Money value={totals.goods} /></TableCell><TableCell /></TableRow>
                <TableRow><TableCell className="ps-4" colSpan={3}>Freight (spread into item cost by value)</TableCell><TableCell className="text-end"><Money value={totals.freight} /></TableCell><TableCell /></TableRow>
                <TableRow><TableCell className="ps-4 font-semibold" colSpan={3}>Bill total</TableCell><TableCell className="text-end"><Money value={totals.grandTotal} className="font-bold" /></TableCell><TableCell /></TableRow>
              </TableFooter>
            </Table>
          </div>
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Payment">
            <DetailList columns={1} items={[
              { label: "Bill total", value: <Money value={row.total} /> },
              { label: "Paid / settled", value: <Money value={row.paid} /> },
              { label: "Still owed on this bill", value: <Money value={row.outstanding} className={row.outstanding > 0 ? "text-destructive" : ""} /> },
              { label: "Supplier", value: supplier ? <Link href={`/suppliers/${supplier.id}`} className="text-primary hover:underline">{supplier.businessName}</Link> : "" },
              { label: "Received into", value: derived.warehouseById.get(purchase.warehouseId)?.name },
              { label: "Notes", value: purchase.notes },
            ]} />
          </SectionCard>
          {payments.length > 0 && (
            <SectionCard title="Paid with this bill" contentClassName="p-0">
              <ul className="divide-y text-sm">{payments.map((p) => <li key={p.id} className="flex justify-between px-4 py-2"><span><span className="num font-medium">{p.number}</span> <span className="text-xs text-muted-foreground">{formatDate(p.date)} · {PAYMENT_METHOD_LABELS[p.method]}</span></span><Money value={p.amount} /></li>)}</ul>
            </SectionCard>
          )}
          {returns.length > 0 && (
            <SectionCard title="Returns" contentClassName="p-0">
              <ul className="divide-y text-sm">{returns.map((r) => <li key={r.id} className="flex justify-between px-4 py-2"><span><span className="num font-medium">{r.number}</span> <span className="text-xs text-muted-foreground">{formatDate(r.date)} · {r.reason}</span></span><Money value={-returnValue(r)} colorize /></li>)}</ul>
            </SectionCard>
          )}
          <SectionCard title="Accounting entries" contentClassName="p-0">
            <Table>
              <TableBody>
                {journal.flatMap((j) => j.lines.map((l, i) => (
                  <TableRow key={`${j.id}-${i}`} className="text-xs">
                    <TableCell className="ps-4"><span className="num text-muted-foreground">{l.accountCode}</span> {state.ledgerAccounts.find((a) => a.code === l.accountCode)?.name}</TableCell>
                    <TableCell className="text-end">{l.debit ? <>Dr <Money value={l.debit} decimals={0} /></> : ""}</TableCell>
                    <TableCell className="pe-4 text-end">{l.credit ? <>Cr <Money value={l.credit} decimals={0} /></> : ""}</TableCell>
                  </TableRow>
                )))}
              </TableBody>
            </Table>
          </SectionCard>
        </div>
      </div>
    </>
  );
}

export function PurchaseReturnsView() {
  const { state, derived } = useData();
  const purchaseById = useMemo(() => new Map(state.purchases.map((p) => [p.id, p])), [state.purchases]);
  const columns: Column<PurchaseReturn>[] = [
    { id: "number", header: "Return", cell: (r) => <span className="num font-medium">{r.number}{r.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (r) => r.number },
    { id: "date", header: "Date", cell: (r) => formatDate(r.date), sortValue: (r) => r.date },
    { id: "bill", header: "Bill", cell: (r) => <Link href={`/purchases/${r.purchaseId}`} className="num text-primary hover:underline">{purchaseById.get(r.purchaseId)?.number}</Link>, sortValue: (r) => purchaseById.get(r.purchaseId)?.number ?? "" },
    { id: "supplier", header: "Supplier", cell: (r) => derived.supplierById.get(r.supplierId)?.businessName, sortValue: (r) => derived.supplierById.get(r.supplierId)?.businessName ?? "" },
    { id: "items", header: "Items", cell: (r) => <span className="text-xs">{r.lines.map((l) => `${derived.productById.get(l.productId)?.name} × ${formatQty(l.qty)}`).join(", ")}</span>, exportValue: (r) => r.lines.map((l) => `${derived.productById.get(l.productId)?.name} x ${l.qty}`).join("; "), hideBelow: "md" },
    { id: "reason", header: "Reason", cell: (r) => <span className="text-xs">{r.reason}</span>, exportValue: (r) => r.reason, hideBelow: "lg" },
    { id: "value", header: "Value", cell: (r) => <Money value={returnValue(r)} className="font-medium" />, sortValue: returnValue, align: "right" },
  ];
  return (
    <>
      <PageHeader
        title="Purchase Returns"
        breadcrumbs={[{ label: "Purchases", href: "/purchases" }, { label: "Purchase Returns" }]}
        description="Goods sent back to suppliers. Each return reduces stock and what we owe."
        actions={<PurchaseReturnDialog trigger={<Button size="sm" className="h-8"><Plus /> New return</Button>} />}
      />
      <DataTable data={state.purchaseReturns} columns={columns} getRowId={(r) => r.id} searchText={(r) => `${r.number} ${derived.supplierById.get(r.supplierId)?.businessName} ${r.reason}`} defaultSort={{ id: "date", desc: true }} exportFileName="purchase-returns" emptyTitle="No purchase returns" footer={(v) => ({ number: <span className="text-xs">{v.length} returns</span>, value: <Money value={sum(v, returnValue)} className="font-semibold" /> })} />
    </>
  );
}
