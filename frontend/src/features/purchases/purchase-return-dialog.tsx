"use client";

import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { UNIT_LABELS, formatDate, formatQty } from "@/lib/domain/format";
import { purchaseLineTotal } from "@/lib/domain/invoice";
import { round2 } from "@/lib/domain/money";

/**
 * Return goods to a supplier against a posted bill. Quantity is limited to
 * what was bought minus earlier returns, and to what is still in stock.
 * The supplier balance is reduced at the net rate paid per unit.
 */
export function PurchaseReturnDialog({ purchaseId: fixedId, trigger }: { purchaseId?: string; trigger: ReactNode }) {
  const { state, derived, actions } = useData();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const purchaseId = fixedId ?? picked;
  const purchase = purchaseId ? state.purchases.find((p) => p.id === purchaseId) : undefined;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(DEMO_TODAY);
  const [attempted, setAttempted] = useState(false);

  const returned = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of state.purchaseReturns) if (r.purchaseId === purchaseId) for (const l of r.lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.qty);
    return m;
  }, [state.purchaseReturns, purchaseId]);

  const rows = (purchase?.lines ?? []).map((l) => {
    const p = derived.productById.get(l.productId);
    const rate = l.qty ? round2(purchaseLineTotal(l) / l.qty) : 0;
    const inStock = purchase ? (derived.stockByWarehouse.get(`${l.productId}|${purchase.warehouseId}`)?.qty ?? 0) : 0;
    const max = Math.max(Math.min(l.qty - (returned.get(l.productId) ?? 0), inStock), 0);
    return { line: l, product: p, rate, max, qty: qty[l.id] ?? 0 };
  });
  const value = round2(rows.reduce((s, r) => s + r.qty * r.rate, 0));

  const errors: string[] = [];
  if (!purchase) errors.push("Choose the purchase bill.");
  if (purchase && !rows.some((r) => r.qty > 0)) errors.push("Enter a quantity to return.");
  if (rows.some((r) => r.qty > r.max)) errors.push("A quantity is more than can be returned (bought − already returned, limited by stock on hand).");
  if (reason.trim().length < 5) errors.push("Enter a reason (at least 5 characters).");
  if (purchase && date < purchase.date) errors.push("Return date cannot be before the bill date.");

  const reset = () => {
    setPicked(null);
    setQty({});
    setReason("");
    setDate(DEMO_TODAY);
    setAttempted(false);
  };

  const eligible = state.purchases.filter((p) => p.status === "POSTED").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 150);

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Return to supplier</DialogTitle>
          <DialogDescription>{purchase ? `${purchase.number} · ${derived.supplierById.get(purchase.supplierId)?.businessName} · bill ${purchase.supplierBillNo} · ${formatDate(purchase.date)}` : "Select the purchase bill the goods came on."}</DialogDescription>
        </DialogHeader>
        {!purchase ? (
          <Command className="rounded-md border">
            <CommandInput placeholder="Search bill # or supplier…" />
            <CommandList className="max-h-[320px]">
              <CommandEmpty>No posted bill found.</CommandEmpty>
              <CommandGroup>
                {eligible.map((p) => (
                  <CommandItem key={p.id} value={`${p.number} ${p.supplierBillNo} ${derived.supplierById.get(p.supplierId)?.businessName}`} onSelect={() => setPicked(p.id)}>
                    <span className="num font-medium">{p.number}</span>
                    <span className="truncate text-muted-foreground">{derived.supplierById.get(p.supplierId)?.businessName}</span>
                    <span className="ms-auto text-xs text-muted-foreground">{formatDate(p.date)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th className="px-3 py-2 text-start font-medium">Item</th>
                    <th className="px-2 py-2 text-end font-medium">Bought</th>
                    <th className="px-2 py-2 text-end font-medium">Can return</th>
                    <th className="px-2 py-2 text-end font-medium">Net rate</th>
                    <th className="w-[110px] px-2 py-2 text-start font-medium">Return qty</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line.id} className="border-b last:border-0">
                      <td className="px-3 py-2 font-medium">{r.product?.name}</td>
                      <td className="num px-2 py-2 text-end">{formatQty(r.line.qty)} {r.product ? UNIT_LABELS[r.product.stockUnit] : ""}</td>
                      <td className="num px-2 py-2 text-end">{formatQty(r.max)}</td>
                      <td className="px-2 py-2 text-end"><Money value={r.rate} /></td>
                      <td className="px-2 py-2"><NumberInput aria-label={`Return quantity for ${r.product?.name}`} value={r.qty} onValueChange={(v) => setQty((q) => ({ ...q, [r.line.id]: v }))} disabled={r.max === 0} className="h-8 w-24" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Return date" htmlFor="prt-date"><Input id="prt-date" type="date" value={date} min={purchase.date} max={DEMO_TODAY} onChange={(e) => setDate(e.target.value || DEMO_TODAY)} /></Field>
              <div className="flex items-end justify-between rounded-md border bg-muted/40 px-3 py-2 text-sm"><span className="text-muted-foreground">Reduces amount we owe by</span><Money value={value} className="font-semibold" /></div>
              <Field label="Reason" htmlFor="prt-reason" required className="sm:col-span-2"><Textarea id="prt-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. thickness below specification" /></Field>
            </div>
            {attempted && errors.length > 0 && (
              <ul role="alert" className="list-disc space-y-0.5 rounded-md border border-destructive/30 bg-destructive/5 py-2 ps-7 pe-3 text-xs text-destructive">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
            )}
          </div>
        )}
        <DialogFooter>
          {purchase && !fixedId && <Button variant="ghost" className="me-auto" onClick={() => setPicked(null)}>Change bill</Button>}
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={!purchase}
            onClick={() => {
              setAttempted(true);
              if (errors.length || !purchase) return;
              actions.createPurchaseReturn({ date, purchaseId: purchase.id, supplierId: purchase.supplierId, lines: rows.filter((r) => r.qty > 0).map((r) => ({ productId: r.line.productId, qty: r.qty, unitPrice: r.rate })), reason: reason.trim() });
              toast.success("Demo purchase return recorded", { description: `Stock reduced and supplier balance lowered by Rs ${value.toLocaleString("en-US")} in this browser session.` });
              setOpen(false);
              reset();
            }}
          >
            Record return (demo)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
