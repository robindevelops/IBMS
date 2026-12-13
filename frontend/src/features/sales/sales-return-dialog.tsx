"use client";

import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { UNIT_LABELS, formatDate, formatQty } from "@/lib/domain/format";
import { invoiceTotals, lineNet } from "@/lib/domain/invoice";
import { round2 } from "@/lib/domain/money";
import type { SalesInvoice } from "@/types/domain";

/** Quantity of each product already returned against an invoice. */
export function returnedQtyByProduct(invoiceId: string, returns: ReadonlyArray<{ invoiceId: string; lines: Array<{ productId: string; qty: number }> }>) {
  const map = new Map<string, number>();
  for (const r of returns) {
    if (r.invoiceId !== invoiceId) continue;
    for (const l of r.lines) map.set(l.productId, (map.get(l.productId) ?? 0) + l.qty);
  }
  return map;
}

/**
 * Sales return: goods come back into stock and the customer is either credited
 * on the khata or refunded in cash. Quantities are limited to what was sold on
 * the invoice minus earlier returns. The refund rate is the net rate charged on
 * the line (after line discount).
 */
export function SalesReturnDialog({ invoiceId: fixedInvoiceId, trigger }: { invoiceId?: string; trigger: ReactNode }) {
  const { state, derived, actions } = useData();
  const [open, setOpen] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const invoiceId = fixedInvoiceId ?? pickedId;
  const invoice = invoiceId ? state.salesInvoices.find((i) => i.id === invoiceId) : undefined;

  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(DEMO_TODAY);
  const [settlement, setSettlement] = useState<"KHATA_CREDIT" | "CASH_REFUND">("KHATA_CREDIT");
  const [attempted, setAttempted] = useState(false);

  const customer = invoice ? derived.customerById.get(invoice.customerId) : undefined;
  const returned = useMemo(() => (invoice ? returnedQtyByProduct(invoice.id, state.salesReturns) : new Map<string, number>()), [invoice, state.salesReturns]);

  const rows = (invoice?.lines ?? []).map((l) => {
    const rate = l.qty > 0 ? round2(lineNet(l) / l.qty) : 0;
    const max = Math.max(l.qty - (returned.get(l.productId) ?? 0), 0);
    return { line: l, rate, max, qty: qty[l.id] ?? 0 };
  });
  const value = round2(rows.reduce((s, r) => s + r.qty * r.rate, 0));
  const overMax = rows.some((r) => r.qty > r.max);
  const anyQty = rows.some((r) => r.qty > 0);

  const errors: string[] = [];
  if (!invoice) errors.push("Select the invoice the goods were sold on.");
  if (invoice && !anyQty) errors.push("Enter the quantity being returned for at least one item.");
  if (overMax) errors.push("A return quantity is more than what is left to return on the invoice.");
  if (reason.trim().length < 5) errors.push("Enter a reason (at least 5 characters).");
  if (invoice && date < invoice.date) errors.push("Return date cannot be before the invoice date.");
  if (date > DEMO_TODAY) errors.push("Return date cannot be in the future.");

  const reset = () => {
    setPickedId(null);
    setQty({});
    setReason("");
    setDate(DEMO_TODAY);
    setAttempted(false);
    setSettlement("KHATA_CREDIT");
  };

  const submit = () => {
    setAttempted(true);
    if (errors.length || !invoice || !customer) return;
    const finalSettlement = customer.isWalkIn ? "CASH_REFUND" : settlement;
    actions.createSalesReturn({
      date,
      invoiceId: invoice.id,
      customerId: invoice.customerId,
      lines: rows.filter((r) => r.qty > 0).map((r) => ({ productId: r.line.productId, qty: r.qty, unitPrice: r.rate, unitCost: r.line.unitCost })),
      reason: reason.trim(),
      settlement: finalSettlement,
    });
    toast.success("Demo sales return recorded", {
      description: `${finalSettlement === "CASH_REFUND" ? "Cash refund" : "Khata credit"} of Rs ${value.toLocaleString("en-US")}. Stock and balances recalculated in this browser session only.`,
    });
    setOpen(false);
    reset();
  };

  const eligible = useMemo(
    () => [...state.salesInvoices].filter((i) => i.status === "POSTED" && i.kind === "GOODS").sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number)).slice(0, 200),
    [state.salesInvoices],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Sales return</DialogTitle>
          <DialogDescription>
            {invoice ? (
              <>
                Against {invoice.number} · {invoice.customerName} · {formatDate(invoice.date)}
              </>
            ) : (
              "Select the invoice the goods were sold on."
            )}
          </DialogDescription>
        </DialogHeader>

        {!invoice ? (
          <InvoicePicker invoices={eligible} onPick={setPickedId} />
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                    <th className="px-3 py-2 text-start font-medium">Item</th>
                    <th className="px-2 py-2 text-end font-medium">Sold</th>
                    <th className="px-2 py-2 text-end font-medium">Can return</th>
                    <th className="px-2 py-2 text-end font-medium">Rate</th>
                    <th className="w-[110px] px-2 py-2 text-start font-medium">Return qty</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line.id} className="border-b last:border-0">
                      <td className="px-3 py-2">
                        <div className="font-medium">{r.line.description}</div>
                        {r.qty > r.max && <div className="text-xs text-destructive">Maximum {formatQty(r.max)}</div>}
                      </td>
                      <td className="num px-2 py-2 text-end">
                        {formatQty(r.line.qty)} {UNIT_LABELS[r.line.unit]}
                      </td>
                      <td className="num px-2 py-2 text-end">{formatQty(r.max)}</td>
                      <td className="px-2 py-2 text-end">
                        <Money value={r.rate} />
                      </td>
                      <td className="px-2 py-2">
                        <NumberInput aria-label={`Return quantity for ${r.line.description}`} value={r.qty} onValueChange={(v) => setQty((q) => ({ ...q, [r.line.id]: v }))} disabled={r.max === 0} className="h-8 w-24" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Return date" htmlFor="ret-date" required>
                <Input id="ret-date" type="date" value={date} min={invoice.date} max={DEMO_TODAY} onChange={(e) => setDate(e.target.value || DEMO_TODAY)} />
              </Field>
              <Field label="Settlement" required>
                {customer?.isWalkIn ? (
                  <p className="pt-2 text-sm">Cash refund (walk-in sale)</p>
                ) : (
                  <RadioGroup value={settlement} onValueChange={(v) => setSettlement(v as typeof settlement)} className="flex gap-4 pt-2">
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="KHATA_CREDIT" id="set-khata" />
                      <Label htmlFor="set-khata" className="font-normal">Credit to khata</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="CASH_REFUND" id="set-cash" />
                      <Label htmlFor="set-cash" className="font-normal">Cash refund</Label>
                    </div>
                  </RadioGroup>
                )}
              </Field>
              <Field label="Reason" htmlFor="ret-reason" required className="sm:col-span-2">
                <Textarea id="ret-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. wrong size supplied, damaged on delivery" />
              </Field>
            </div>

            <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-sm">
              <span className="text-muted-foreground">Return value (of invoice total <Money value={invoiceTotals(invoice).grandTotal} decimals={0} />)</span>
              <Money value={value} className="text-base font-semibold" />
            </div>
            {attempted && errors.length > 0 && (
              <ul role="alert" className="list-disc space-y-0.5 rounded-md border border-destructive/30 bg-destructive/5 py-2 ps-7 pe-3 text-xs text-destructive">
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          {invoice && !fixedInvoiceId && (
            <Button variant="ghost" onClick={() => setPickedId(null)} className="me-auto">
              Change invoice
            </Button>
          )}
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!invoice}>
            Record return (demo)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InvoicePicker({ invoices, onPick }: { invoices: SalesInvoice[]; onPick: (id: string) => void }) {
  return (
    <Command className="rounded-md border">
      <CommandInput placeholder="Search invoice number or customer…" />
      <CommandList className="max-h-[320px]">
        <CommandEmpty>No posted invoice found.</CommandEmpty>
        <CommandGroup heading="Recent posted invoices">
          {invoices.map((i) => (
            <CommandItem key={i.id} value={`${i.number} ${i.customerName}`} onSelect={() => onPick(i.id)}>
              <span className="num font-medium">{i.number}</span>
              <span className="truncate text-muted-foreground">{i.customerName}</span>
              <span className="ms-auto text-xs text-muted-foreground">{formatDate(i.date)}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
