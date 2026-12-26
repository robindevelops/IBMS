"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ProductSelector } from "@/components/business/product-selector";
import { Field } from "@/components/shared/form-field";
import { InfoNote } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { UNIT_LABELS, formatQty } from "@/lib/domain/format";
import { round2 } from "@/lib/domain/money";
import type { AdjustmentReason } from "@/types/domain";
import { ADJUSTMENT_REASON_LABELS } from "./movement-labels";

const REMOVE_REASONS: AdjustmentReason[] = ["DAMAGE", "WASTAGE", "COUNT", "THEFT", "OTHER"];
const ADD_REASONS: AdjustmentReason[] = ["FOUND", "COUNT", "OTHER"];

/**
 * Stock adjustment request. Every adjustment is created as "pending approval":
 * stock does not change until the owner approves it (documentation/02 §6).
 */
export function AdjustmentDialog({ productId: fixedProductId, trigger }: { productId?: string; trigger: ReactNode }) {
  const { state, derived, actions } = useData();
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState<string | null>(fixedProductId ?? null);
  const [direction, setDirection] = useState<"REMOVE" | "ADD">("REMOVE");
  const [warehouseId, setWarehouseId] = useState("wh-shop");
  const [qty, setQty] = useState(0);
  const [weightKg, setWeightKg] = useState(0);
  const [reason, setReason] = useState<AdjustmentReason>("DAMAGE");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(DEMO_TODAY);
  const [attempted, setAttempted] = useState(false);

  const product = productId ? derived.productById.get(productId) : undefined;
  const available = product ? (derived.stockByWarehouse.get(`${product.id}|${warehouseId}`)?.qty ?? 0) : 0;
  const unit = product ? UNIT_LABELS[product.stockUnit] : "";

  const errors: string[] = [];
  if (!product) errors.push("Choose a product.");
  if (qty <= 0) errors.push("Enter the quantity.");
  if (product && direction === "REMOVE" && qty > available) errors.push(`Only ${formatQty(available)} ${unit} in this warehouse.`);
  if (notes.trim().length < 5) errors.push("Explain what happened (at least 5 characters).");
  if (date > DEMO_TODAY) errors.push("Date cannot be in the future.");

  const reset = () => {
    setProductId(fixedProductId ?? null);
    setDirection("REMOVE");
    setQty(0);
    setWeightKg(0);
    setReason("DAMAGE");
    setNotes("");
    setDate(DEMO_TODAY);
    setAttempted(false);
  };

  const submit = () => {
    setAttempted(true);
    if (errors.length || !product) return;
    const sign = direction === "REMOVE" ? -1 : 1;
    const weight = product.tracksWeight ? round2(sign * (weightKg || qty * (product.weightKgPerUnit ?? 0))) : null;
    actions.addAdjustment({
      date,
      warehouseId,
      reason,
      lines: [{ productId: product.id, qty: sign * qty, weightKg: weight }],
      notes: notes.trim(),
      status: "PENDING_APPROVAL",
      requestedBy: "emp-1",
    });
    toast.success("Adjustment submitted for approval (demo)", { description: "Stock changes only after the owner approves it on the Stock Adjustments page." });
    setOpen(false);
    reset();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Stock adjustment</DialogTitle>
          <DialogDescription>For damage, cutting wastage, count differences or found stock. Sales and purchases are never entered here.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!fixedProductId && (
            <Field label="Product" required>
              {product ? (
                <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                  <span className="font-medium">{product.name}</span>
                  <Button variant="ghost" size="sm" onClick={() => setProductId(null)}>
                    Change
                  </Button>
                </div>
              ) : (
                <ProductSelector onSelect={(p) => setProductId(p.id)} placeholder="Search product…" />
              )}
            </Field>
          )}
          {fixedProductId && product && <p className="text-sm font-medium">{product.name}</p>}

          <RadioGroup
            value={direction}
            onValueChange={(v) => {
              setDirection(v as "REMOVE" | "ADD");
              setReason(v === "ADD" ? "FOUND" : "DAMAGE");
            }}
            className="flex gap-6"
          >
            <div className="flex items-center gap-2">
              <RadioGroupItem value="REMOVE" id="adj-remove" />
              <Label htmlFor="adj-remove" className="font-normal">Remove stock</Label>
            </div>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="ADD" id="adj-add" />
              <Label htmlFor="adj-add" className="font-normal">Add stock</Label>
            </div>
          </RadioGroup>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Warehouse" htmlFor="adj-wh">
              <Select value={warehouseId} onValueChange={setWarehouseId}>
                <SelectTrigger id="adj-wh" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {state.warehouses.filter((w) => w.isActive).map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Reason" htmlFor="adj-reason">
              <Select value={reason} onValueChange={(v) => setReason(v as AdjustmentReason)}>
                <SelectTrigger id="adj-reason" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(direction === "REMOVE" ? REMOVE_REASONS : ADD_REASONS).map((r) => (
                    <SelectItem key={r} value={r}>
                      {ADJUSTMENT_REASON_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={`Quantity${unit ? ` (${unit})` : ""}`} htmlFor="adj-qty" required hint={product ? `In this warehouse: ${formatQty(available)} ${unit}` : undefined}>
              <NumberInput id="adj-qty" value={qty} onValueChange={setQty} />
            </Field>
            <Field label="Date" htmlFor="adj-date">
              <Input id="adj-date" type="date" value={date} max={DEMO_TODAY} onChange={(e) => setDate(e.target.value || DEMO_TODAY)} />
            </Field>
            {product?.tracksWeight && (
              <Field label="Weight (kg)" htmlFor="adj-wt" hint="Empty = standard weight" className="col-span-2 sm:col-span-1">
                <NumberInput id="adj-wt" value={weightKg} onValueChange={setWeightKg} />
              </Field>
            )}
            <Field label="What happened?" htmlFor="adj-notes" required className="col-span-2">
              <Textarea id="adj-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. 3 sheets bent while unloading from truck" />
            </Field>
          </div>
          {product && qty > 0 && (
            <p className="text-xs text-muted-foreground">
              Value at average cost: <Money value={qty * product.avgCost} className="font-medium text-foreground" /> {direction === "REMOVE" ? "will be written off as stock loss" : "will be added to inventory"} once approved.
            </p>
          )}
          <InfoNote>Adjustments wait for the owner&apos;s approval before stock changes.</InfoNote>
          {attempted && errors.length > 0 && (
            <ul role="alert" className="list-disc space-y-0.5 rounded-md border border-destructive/30 bg-destructive/5 py-2 ps-7 pe-3 text-xs text-destructive">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit}>Submit for approval</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
