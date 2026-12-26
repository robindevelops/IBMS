"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CircleAlert, PackagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ProductSelector } from "@/components/business/product-selector";
import { Field } from "@/components/shared/form-field";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { PAYMENT_METHOD_LABELS, UNIT_LABELS, formatMoney, formatQty } from "@/lib/domain/format";
import { landedUnitCost, purchaseLineTotal, purchaseTotals } from "@/lib/domain/invoice";
import { round2 } from "@/lib/domain/money";
import type { PaymentMethod, Product, PurchaseLine } from "@/types/domain";
import { cn } from "@/lib/utils";

interface DraftLine {
  key: string;
  productId: string;
  qty: number;
  weightKg: number | null;
  weightTouched: boolean;
  unitPrice: number;
  discount: number;
}

const METHODS: PaymentMethod[] = ["CASH", "BANK_TRANSFER", "CHEQUE", "RAAST"];

function autoWeight(p: Product, qty: number) {
  return p.tracksWeight && p.weightKgPerUnit ? round2(qty * p.weightKgPerUnit) : null;
}

/** Purchase entry: records a supplier's bill and receives the goods into stock. */
export function NewPurchaseView({ initialSupplierId, purchaseOrderId }: { initialSupplierId?: string; purchaseOrderId?: string }) {
  const router = useRouter();
  const { state, derived, actions } = useData();
  const po = purchaseOrderId ? state.purchaseOrders.find((o) => o.id === purchaseOrderId) : undefined;

  const [supplierId, setSupplierId] = useState(po?.supplierId ?? (initialSupplierId && derived.supplierById.has(initialSupplierId) ? initialSupplierId : ""));
  const [billNo, setBillNo] = useState("");
  const [date, setDate] = useState(DEMO_TODAY);
  const [warehouseId, setWarehouseId] = useState("wh-shop");
  const [lines, setLines] = useState<DraftLine[]>(() =>
    (po?.lines ?? []).flatMap((l, i) => {
      const p = derived.productById.get(l.productId);
      return p ? [{ key: `po-${i}`, productId: p.id, qty: l.qty, weightKg: autoWeight(p, l.qty), weightTouched: false, unitPrice: l.unitPrice, discount: 0 }] : [];
    }),
  );
  const [freight, setFreight] = useState(0);
  const [paid, setPaid] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [accountId, setAccountId] = useState("acc-cash");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState(po ? `Against ${po.number}` : "");
  const [attempted, setAttempted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const supplier = supplierId ? derived.supplierById.get(supplierId) : undefined;
  const supplierBalance = supplier ? (derived.payables.bySupplier.get(supplier.id)?.balance ?? 0) : 0;

  const purchaseLines: PurchaseLine[] = useMemo(
    () =>
      lines.map((l) => {
        const p = derived.productById.get(l.productId)!;
        return { id: l.key, productId: l.productId, qty: l.qty, weightKg: l.weightKg, priceBasis: p.priceBasis, unitPrice: l.unitPrice, discount: l.discount };
      }),
    [lines, derived.productById],
  );
  const totals = purchaseTotals({ lines: purchaseLines, freight });
  const draft = { lines: purchaseLines, freight };

  const duplicateBill = !!billNo.trim() && state.purchases.some((p) => p.supplierId === supplierId && p.status !== "CANCELLED" && p.supplierBillNo.trim().toLowerCase() === billNo.trim().toLowerCase());

  const lineIssues = new Map<string, string>();
  for (const l of lines) {
    const p = derived.productById.get(l.productId)!;
    if (l.qty <= 0) lineIssues.set(l.key, "Enter a quantity");
    else if (p.priceBasis === "KG" && !(l.weightKg && l.weightKg > 0)) lineIssues.set(l.key, "Enter the weighed kg (billed per kg)");
    else if (l.unitPrice <= 0) lineIssues.set(l.key, "Enter the rate");
    else if (l.discount > purchaseLineTotal({ ...purchaseLines.find((x) => x.id === l.key)!, discount: 0 })) lineIssues.set(l.key, "Discount is more than the line");
  }
  const errors: string[] = [];
  if (!supplier) errors.push("Choose the supplier.");
  if (!billNo.trim()) errors.push("Enter the supplier's bill number (for matching their statement).");
  if (duplicateBill) errors.push("This supplier bill number is already recorded. Check for a duplicate entry.");
  if (lines.length === 0) errors.push("Add at least one item.");
  if (lineIssues.size) errors.push(`Fix ${lineIssues.size} item line${lineIssues.size > 1 ? "s" : ""}.`);
  if (date > DEMO_TODAY) errors.push("Date cannot be in the future.");
  if (paid < 0 || paid > totals.grandTotal + 0.001) errors.push("Amount paid must be between zero and the bill total.");
  if (paid > 0 && method === "CHEQUE" && !reference.trim()) errors.push("Enter the cheque number.");

  const addProduct = (p: Product) => {
    if (p.kind !== "STOCK") return;
    if (lines.some((l) => l.productId === p.id)) {
      toast.message(`${p.name} is already on this bill`);
      return;
    }
    setLines((ls) => [...ls, { key: crypto.randomUUID(), productId: p.id, qty: 1, weightKg: autoWeight(p, 1), weightTouched: false, unitPrice: p.purchasePrice, discount: 0 }]);
  };
  const updateLine = (key: string, patch: Partial<DraftLine>) =>
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.qty !== undefined && !next.weightTouched) next.weightKg = autoWeight(derived.productById.get(l.productId)!, patch.qty);
        return next;
      }),
    );

  const post = () => {
    if (!supplier) return;
    const id = actions.createPurchase(
      { supplierId: supplier.id, supplierBillNo: billNo.trim(), date, warehouseId, lines: purchaseLines, freight: totals.freight, notes: notes.trim() },
      paid > 0 ? { amount: round2(paid), method, accountId, reference: reference.trim() } : undefined,
    );
    if (po) {
      const complete = po.lines.every((pl) => (lines.find((l) => l.productId === pl.productId)?.qty ?? 0) >= pl.qty);
      actions.updatePurchaseOrder(po.id, { status: complete ? "RECEIVED" : "PARTIALLY_RECEIVED" });
    }
    toast.success("Demo purchase posted", { description: "Stock, average cost and the supplier balance were updated in this browser session only." });
    router.push(`/purchases/${id}`);
  };

  return (
    <>
      <PageHeader
        title="New Purchase"
        breadcrumbs={[{ label: "Purchases", href: "/purchases" }, { label: "New Purchase" }]}
        description={po ? `Receiving goods against ${po.number}. Adjust quantities and rates to match the supplier's bill.` : "Enter the supplier's bill. Goods are received into stock when you post."}
        meta={<StatusBadge tone="warning" label="Demo mode" />}
      />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <SectionCard title="Bill details">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              <Field label="Supplier" htmlFor="pu-sup" required className="lg:col-span-2">
                <Select value={supplierId} onValueChange={setSupplierId} disabled={!!po}>
                  <SelectTrigger id="pu-sup" className="w-full"><SelectValue placeholder="Choose supplier" /></SelectTrigger>
                  <SelectContent>
                    {state.suppliers.filter((s) => s.status === "ACTIVE").map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.businessName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Supplier bill #" htmlFor="pu-bill" required error={duplicateBill ? "Already recorded for this supplier" : undefined}>
                <Input id="pu-bill" value={billNo} onChange={(e) => setBillNo(e.target.value)} maxLength={30} />
              </Field>
              <Field label="Bill date" htmlFor="pu-date" required>
                <Input id="pu-date" type="date" value={date} max={DEMO_TODAY} onChange={(e) => setDate(e.target.value || DEMO_TODAY)} />
              </Field>
              <Field label="Receive into" htmlFor="pu-wh">
                <Select value={warehouseId} onValueChange={setWarehouseId}>
                  <SelectTrigger id="pu-wh" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {state.warehouses.filter((w) => w.isActive && w.kind !== "DAMAGED").map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              {supplier && (
                <div className="flex items-end text-xs text-muted-foreground lg:col-span-3">
                  Current balance with {supplier.businessName}: <Money value={supplierBalance} className="ms-1 font-medium text-foreground" /> · terms {supplier.paymentTermsDays ? `${supplier.paymentTermsDays} days` : "cash"}
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard title={`Items${lines.length ? ` (${lines.length})` : ""}`} contentClassName="p-0">
            <div className="border-b p-3">
              <ProductSelector onSelect={addProduct} showCost placeholder="Search product to add…" />
            </div>
            {lines.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">No items yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                      <th className="px-3 py-2 text-start font-medium">Item</th>
                      <th className="w-[100px] px-2 py-2 text-start font-medium">Qty</th>
                      <th className="w-[96px] px-2 py-2 text-start font-medium">Weight (kg)</th>
                      <th className="w-[110px] px-2 py-2 text-start font-medium">Rate (Rs)</th>
                      <th className="w-[90px] px-2 py-2 text-start font-medium">Disc.</th>
                      <th className="w-[120px] px-2 py-2 text-end font-medium">Amount</th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => {
                      const p = derived.productById.get(l.productId)!;
                      const pl = purchaseLines.find((x) => x.id === l.key)!;
                      const landed = landedUnitCost(draft, pl);
                      const issue = attempted ? lineIssues.get(l.key) : undefined;
                      return (
                        <tr key={l.key} className={cn("border-b align-top last:border-0", issue && "bg-destructive/5")}>
                          <td className="px-3 py-2">
                            <div className="font-medium">{p.name}</div>
                            <div className="text-xs text-muted-foreground">
                              Landed cost {formatMoney(landed, { decimals: 0 })}/{UNIT_LABELS[p.stockUnit].toLowerCase()} · current avg {formatMoney(p.avgCost, { decimals: 0 })}
                            </div>
                            {issue && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-destructive"><CircleAlert className="size-3.5" />{issue}</p>}
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-center gap-1">
                              <NumberInput aria-label={`Quantity of ${p.name}`} value={l.qty} onValueChange={(v) => updateLine(l.key, { qty: v })} className="h-8 w-16" />
                              <span className="text-xs text-muted-foreground">{UNIT_LABELS[p.stockUnit]}</span>
                            </div>
                          </td>
                          <td className="px-2 py-2">
                            {p.tracksWeight ? <NumberInput aria-label={`Weight of ${p.name}`} value={l.weightKg} onValueChange={(v) => updateLine(l.key, { weightKg: v, weightTouched: true })} className="h-8 w-20" /> : <span className="text-xs text-muted-foreground">—</span>}
                          </td>
                          <td className="px-2 py-2">
                            <NumberInput aria-label={`Rate of ${p.name}`} value={l.unitPrice} onValueChange={(v) => updateLine(l.key, { unitPrice: v })} className="h-8 w-24" />
                            <p className="mt-0.5 text-[11px] text-muted-foreground">per {p.priceBasis === "KG" ? "kg" : UNIT_LABELS[p.stockUnit].toLowerCase()}</p>
                          </td>
                          <td className="px-2 py-2">
                            <NumberInput aria-label={`Discount on ${p.name}`} value={l.discount} onValueChange={(v) => updateLine(l.key, { discount: v })} className="h-8 w-20" />
                          </td>
                          <td className="px-2 py-2.5 text-end"><Money value={purchaseLineTotal(pl)} className="font-medium" /></td>
                          <td className="px-1 py-1.5">
                            <Button variant="ghost" size="icon-sm" aria-label={`Remove ${p.name}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 className="text-muted-foreground" /></Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
          <SectionCard title="Notes">
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Vehicle number, builty/transport receipt, quality remarks…" />
          </SectionCard>
        </div>

        <div className="space-y-4 xl:sticky xl:top-16">
          <SectionCard title="Bill total">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Goods</dt><dd><Money value={totals.goods} /></dd></div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Freight / carriage</dt>
                <dd><NumberInput aria-label="Freight" value={freight} onValueChange={setFreight} className="h-8 w-28 text-end" /></dd>
              </div>
              <p className="text-[11px] text-muted-foreground">Freight is added to the cost of the items (by value), not booked as an expense.</p>
              <div className="flex items-baseline justify-between border-t pt-3">
                <dt className="font-semibold">Total payable</dt>
                <dd><Money value={totals.grandTotal} className="text-2xl font-bold" /></dd>
              </div>
            </dl>
          </SectionCard>
          <SectionCard title="Paid now (optional)">
            <div className="space-y-3">
              <Field label="Amount paid (Rs)" htmlFor="pu-paid">
                <NumberInput id="pu-paid" value={paid} onValueChange={setPaid} className="text-end" />
              </Field>
              {paid > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Field label="Method" htmlFor="pu-method">
                    <Select value={method} onValueChange={(v) => { setMethod(v as PaymentMethod); setAccountId(v === "CASH" ? "acc-cash" : "acc-bank-1"); }}>
                      <SelectTrigger id="pu-method" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{METHODS.map((m) => <SelectItem key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="From" htmlFor="pu-acc">
                    <Select value={accountId} onValueChange={setAccountId}>
                      <SelectTrigger id="pu-acc" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{state.moneyAccounts.filter((a) => (method === "CASH" ? a.kind === "CASH" : a.kind === "BANK")).map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  {method !== "CASH" && (
                    <Field label={method === "CHEQUE" ? "Cheque #" : "Reference"} htmlFor="pu-ref" className="col-span-2"><Input id="pu-ref" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
                  )}
                </div>
              )}
              <div className="flex justify-between border-t pt-2 text-sm">
                <span className="text-muted-foreground">Added to supplier balance</span>
                <Money value={Math.max(totals.grandTotal - paid, 0)} className="font-semibold" />
              </div>
            </div>
          </SectionCard>
          {attempted && errors.length > 0 && (
            <ul role="alert" className="list-disc space-y-0.5 rounded-md border border-destructive/30 bg-destructive/5 py-2 ps-7 pe-3 text-xs text-destructive">
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          <Button size="lg" className="h-11 w-full" onClick={() => { setAttempted(true); if (errors.length === 0) setConfirmOpen(true); }}>
            <PackagePlus /> Post purchase
          </Button>
          <InfoNote>Posting adds stock, updates each item&apos;s moving-average cost and the supplier&apos;s balance. Demo only — nothing is saved to a server.</InfoNote>
        </div>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Post this purchase?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>{supplier?.businessName} · bill {billNo} · {lines.length} items ({formatQty(lines.reduce((s, l) => s + l.qty, 0))} units)</p>
                <p>Total <strong className="text-foreground">{formatMoney(totals.grandTotal)}</strong>{paid > 0 ? `, paid now ${formatMoney(paid)}` : ", nothing paid now"}.</p>
                <p>A posted purchase cannot be edited; mistakes are fixed by cancelling it or with a purchase return.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Back</AlertDialogCancel>
            <AlertDialogAction onClick={post}>Post purchase (demo)</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
