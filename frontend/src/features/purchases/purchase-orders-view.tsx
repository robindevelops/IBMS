"use client";

import Link from "next/link";
import { useState } from "react";
import { Eye, PackageCheck, Plus, Send, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ProductSelector } from "@/components/business/product-selector";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { ConfirmationDialog, InfoNote } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY, addDays } from "@/lib/domain/dates";
import { UNIT_LABELS, formatDate, formatQty } from "@/lib/domain/format";
import { round2, sum } from "@/lib/domain/money";
import type { PurchaseOrder } from "@/types/domain";

const poValue = (o: PurchaseOrder) => round2(o.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0));

export function PurchaseOrdersView() {
  const { state, derived } = useData();
  const columns: Column<PurchaseOrder>[] = [
    { id: "number", header: "PO", cell: (o) => <span className="num font-medium">{o.number}</span>, sortValue: (o) => o.number },
    { id: "date", header: "Date", cell: (o) => formatDate(o.date), sortValue: (o) => o.date },
    { id: "supplier", header: "Supplier", cell: (o) => derived.supplierById.get(o.supplierId)?.businessName, sortValue: (o) => derived.supplierById.get(o.supplierId)?.businessName ?? "" },
    { id: "items", header: "Items", cell: (o) => o.lines.length, sortValue: (o) => o.lines.length, align: "right", hideBelow: "md" },
    { id: "expected", header: "Expected", cell: (o) => <span className={o.expectedDate < DEMO_TODAY && (o.status === "SENT" || o.status === "PARTIALLY_RECEIVED") ? "font-medium text-destructive" : ""}>{formatDate(o.expectedDate)}</span>, sortValue: (o) => o.expectedDate, hideBelow: "md" },
    { id: "value", header: "Est. value", cell: (o) => <Money value={poValue(o)} decimals={0} />, sortValue: poValue, align: "right" },
    { id: "status", header: "Status", cell: (o) => <StatusBadge status={o.status} />, sortValue: (o) => o.status },
    { id: "actions", header: "", cell: (o) => <PODetailDialog order={o} />, align: "right" },
  ];
  const filters: FilterDef<PurchaseOrder>[] = [
    { id: "status", label: "Status", options: ["DRAFT", "SENT", "PARTIALLY_RECEIVED", "RECEIVED", "CLOSED"].map((s) => ({ value: s, label: s.replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()) })), predicate: (o, v) => o.status === v },
    { id: "supplier", label: "Supplier", options: state.suppliers.map((s) => ({ value: s.id, label: s.businessName })), predicate: (o, v) => o.supplierId === v },
  ];
  return (
    <>
      <PageHeader title="Purchase Orders" breadcrumbs={[{ label: "Purchases", href: "/purchases" }, { label: "Purchase Orders" }]} description="Orders placed with suppliers before goods arrive. A purchase order does not affect stock or accounts; the bill does." actions={<NewPODialog />} />
      <DataTable data={state.purchaseOrders} columns={columns} getRowId={(o) => o.id} searchText={(o) => `${o.number} ${derived.supplierById.get(o.supplierId)?.businessName}`} filters={filters} defaultSort={{ id: "date", desc: true }} exportFileName="purchase-orders" emptyTitle="No purchase orders" />
    </>
  );
}

function PODetailDialog({ order }: { order: PurchaseOrder }) {
  const { derived, actions } = useData();
  const supplier = derived.supplierById.get(order.supplierId);
  const canReceive = order.status === "SENT" || order.status === "PARTIALLY_RECEIVED" || order.status === "DRAFT";
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7"><Eye /> View</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">{order.number} <StatusBadge status={order.status} /></DialogTitle>
          <DialogDescription>{supplier?.businessName} · ordered {formatDate(order.date)} · expected {formatDate(order.expectedDate)}</DialogDescription>
        </DialogHeader>
        <div className="rounded-md border">
          <Table>
            <TableHeader><TableRow><TableHead className="ps-3">Item</TableHead><TableHead className="text-end">Qty</TableHead><TableHead className="text-end">Rate</TableHead><TableHead className="pe-3 text-end">Amount</TableHead></TableRow></TableHeader>
            <TableBody>
              {order.lines.map((l) => {
                const p = derived.productById.get(l.productId);
                return <TableRow key={l.productId}><TableCell className="ps-3">{p?.name}</TableCell><TableCell className="num text-end">{formatQty(l.qty)} {p ? UNIT_LABELS[p.stockUnit] : ""}</TableCell><TableCell className="text-end"><Money value={l.unitPrice} />{p?.priceBasis === "KG" && <span className="text-xs text-muted-foreground">/kg</span>}</TableCell><TableCell className="pe-3 text-end"><Money value={l.qty * l.unitPrice * (p?.priceBasis === "KG" ? (p.weightKgPerUnit ?? 1) : 1)} decimals={0} /></TableCell></TableRow>;
              })}
            </TableBody>
          </Table>
        </div>
        {order.notes && <p className="text-sm text-muted-foreground">Notes: {order.notes}</p>}
        <DialogFooter className="flex-wrap gap-2">
          {order.status === "DRAFT" && (
            <Button variant="outline" onClick={() => { actions.updatePurchaseOrder(order.id, { status: "SENT" }); toast.success(`${order.number} marked as sent (demo)`, { description: "Sending POs to suppliers by WhatsApp/email is a backend feature; this only records that you sent it." }); }}>
              <Send /> Mark as sent
            </Button>
          )}
          {(order.status === "SENT" || order.status === "PARTIALLY_RECEIVED") && (
            <ConfirmationDialog trigger={<Button variant="outline"><XCircle /> Close PO</Button>} title={`Close ${order.number}?`} description="Closing means no more goods are expected on this order. It stays on record." confirmLabel="Close PO" onConfirm={() => { actions.updatePurchaseOrder(order.id, { status: "CLOSED" }); toast.success(`${order.number} closed (demo)`); }} />
          )}
          {canReceive && (
            <Button asChild><Link href={`/purchases/new?po=${order.id}`}><PackageCheck /> Receive goods</Link></Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface DraftLine { productId: string; qty: number; unitPrice: number }

function NewPODialog() {
  const { state, derived, actions } = useData();
  const [open, setOpen] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [expected, setExpected] = useState(addDays(DEMO_TODAY, 7));
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [notes, setNotes] = useState("");
  const [attempted, setAttempted] = useState(false);
  const errors: string[] = [];
  if (!supplierId) errors.push("Choose a supplier.");
  if (!lines.length) errors.push("Add at least one item.");
  if (lines.some((l) => l.qty <= 0 || l.unitPrice <= 0)) errors.push("Every item needs a quantity and rate.");
  if (expected < DEMO_TODAY) errors.push("Expected date cannot be in the past.");
  const reset = () => { setSupplierId(""); setLines([]); setNotes(""); setAttempted(false); setExpected(addDays(DEMO_TODAY, 7)); };
  const estValue = sum(lines, (l) => { const p = derived.productById.get(l.productId); return l.qty * l.unitPrice * (p?.priceBasis === "KG" ? (p.weightKgPerUnit ?? 1) : 1); });

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger asChild><Button size="sm" className="h-8"><Plus /> New purchase order</Button></DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New purchase order</DialogTitle>
          <DialogDescription>Saved as a draft in this browser session (demo).</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Supplier" htmlFor="po-sup" required>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger id="po-sup" className="w-full"><SelectValue placeholder="Choose supplier" /></SelectTrigger>
                <SelectContent>{state.suppliers.filter((s) => s.status === "ACTIVE").map((s) => <SelectItem key={s.id} value={s.id}>{s.businessName}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Expected delivery" htmlFor="po-exp"><Input id="po-exp" type="date" value={expected} min={DEMO_TODAY} onChange={(e) => setExpected(e.target.value)} /></Field>
          </div>
          <ProductSelector onSelect={(p) => { if (p.kind === "STOCK" && !lines.some((l) => l.productId === p.id)) setLines((ls) => [...ls, { productId: p.id, qty: Math.max(p.minStock, 1), unitPrice: p.purchasePrice }]); }} placeholder="Add item…" />
          {lines.length > 0 && (
            <div className="rounded-md border">
              <Table>
                <TableHeader><TableRow><TableHead className="ps-3">Item</TableHead><TableHead>Qty</TableHead><TableHead>Rate</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {lines.map((l, i) => {
                    const p = derived.productById.get(l.productId)!;
                    return (
                      <TableRow key={l.productId}>
                        <TableCell className="ps-3 text-sm">{p.name}</TableCell>
                        <TableCell><div className="flex items-center gap-1"><NumberInput aria-label={`Quantity of ${p.name}`} value={l.qty} onValueChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: v } : x)))} className="h-8 w-20" /><span className="text-xs text-muted-foreground">{UNIT_LABELS[p.stockUnit]}</span></div></TableCell>
                        <TableCell><div className="flex items-center gap-1"><NumberInput aria-label={`Rate of ${p.name}`} value={l.unitPrice} onValueChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, unitPrice: v } : x)))} className="h-8 w-24" /><span className="text-xs text-muted-foreground">/{p.priceBasis === "KG" ? "kg" : UNIT_LABELS[p.stockUnit].toLowerCase()}</span></div></TableCell>
                        <TableCell><Button variant="ghost" size="icon-sm" aria-label={`Remove ${p.name}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 /></Button></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
                <TableFooter><TableRow><TableCell className="ps-3" colSpan={2}>Estimated value</TableCell><TableCell colSpan={2}><Money value={estValue} decimals={0} className="font-semibold" /></TableCell></TableRow></TableFooter>
              </Table>
            </div>
          )}
          <Field label="Notes" htmlFor="po-notes"><Textarea id="po-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <InfoNote>Per-kg items are estimated with their standard weight; the supplier bill records the weighed amount.</InfoNote>
          {attempted && errors.length > 0 && <ul role="alert" className="list-disc rounded-md border border-destructive/30 bg-destructive/5 py-2 ps-7 pe-3 text-xs text-destructive">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={() => {
            setAttempted(true);
            if (errors.length) return;
            actions.createPurchaseOrder({ date: DEMO_TODAY, expectedDate: expected, supplierId, lines, status: "DRAFT", notes: notes.trim() });
            toast.success("Purchase order saved as draft (demo)");
            setOpen(false);
            reset();
          }}>Save draft PO</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
