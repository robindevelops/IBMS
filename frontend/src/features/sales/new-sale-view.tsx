"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CircleAlert, Eye, Keyboard, Printer, ReceiptText, RotateCcw, Save, Trash2, TriangleAlert } from "lucide-react";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CustomerSelector } from "@/components/business/customer-selector";
import { InvoiceDocument } from "@/components/business/invoice-document";
import { ProductSelector } from "@/components/business/product-selector";
import { Field } from "@/components/shared/form-field";
import { ConfirmationDialog, FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { PAYMENT_METHOD_LABELS, UNIT_LABELS, formatMoney, formatQty } from "@/lib/domain/format";
import { calculateTotals, lineGross, lineNet, percentToAmount, type PricedLine } from "@/lib/domain/invoice";
import { round2 } from "@/lib/domain/money";
import type { PaymentMethod, Product } from "@/types/domain";
import { cn } from "@/lib/utils";

interface DraftLine {
  key: string;
  productId: string;
  qty: number;
  weightKg: number | null;
  /** Once the user types a weighed figure we stop auto-calculating it */
  weightTouched: boolean;
  unitPrice: number;
  discount: number;
}

const METHODS: PaymentMethod[] = ["CASH", "BANK_TRANSFER", "CHEQUE", "RAAST", "JAZZCASH", "EASYPAISA"];

function autoWeight(p: Product, qty: number): number | null {
  if (!p.tracksWeight || !p.weightKgPerUnit) return null;
  return round2(qty * p.weightKgPerUnit);
}

function Kbd({ children }: { children: string }) {
  return <kbd className="ms-1.5 rounded border bg-muted px-1 py-px font-mono text-[10px] font-medium text-muted-foreground">{children}</kbd>;
}

/**
 * New Sale: the counter billing screen. Designed for speed at the counter:
 * keyboard first (F3 customer, F4 product, F9 post), live totals, stock and
 * credit checks before posting, and a preview of the printed bill.
 */
export function NewSaleView({ initialCustomerId }: { initialCustomerId?: string }) {
  const router = useRouter();
  const { state, derived, actions } = useData();
  const settings = state.settings;
  const productSearch = useRef<HTMLInputElement>(null);

  const salesStaff = useMemo(() => state.employees.filter((e) => e.status === "ACTIVE" && (e.department === "SALES" || e.department === "MANAGEMENT")), [state.employees]);

  const startCustomer = initialCustomerId && derived.customerById.get(initialCustomerId)?.status !== "INACTIVE" && derived.customerById.has(initialCustomerId) ? initialCustomerId : "cus-walkin";
  const [customerId, setCustomerId] = useState<string | null>(startCustomer);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [date, setDate] = useState(DEMO_TODAY);
  const [salespersonId, setSalespersonId] = useState(() => salesStaff.find((e) => e.department === "SALES")?.id ?? salesStaff[0]?.id ?? "");
  const [warehouseId, setWarehouseId] = useState("wh-shop");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [discountMode, setDiscountMode] = useState<"AMOUNT" | "PERCENT">("AMOUNT");
  const [discountInput, setDiscountInput] = useState(0);
  const [charges, setCharges] = useState(0);
  const [paidMode, setPaidMode] = useState<"FULL" | "CUSTOM">(startCustomer === "cus-walkin" ? "FULL" : "CUSTOM");
  const [paidCustom, setPaidCustom] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [accountId, setAccountId] = useState("acc-cash");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const customer = customerId ? derived.customerById.get(customerId) : undefined;
  const isWalkIn = !!customer?.isWalkIn;
  const previousBalance = customer && !customer.isWalkIn ? (derived.receivables.byCustomer.get(customer.id)?.balance ?? 0) : 0;
  const taxRate = settings.salesTaxRegistered ? settings.defaultTaxRate : 0;
  const warehouses = state.warehouses.filter((w) => w.isActive && w.kind !== "DAMAGED");

  const priced = useMemo(
    () =>
      lines.map((l) => {
        const p = derived.productById.get(l.productId)!;
        const line: PricedLine = { qty: l.qty, weightKg: l.weightKg, priceBasis: p.priceBasis, unitPrice: l.unitPrice, discount: l.discount, taxRate };
        return { draft: l, product: p, line };
      }),
    [lines, derived.productById, taxRate],
  );

  const netLines = priced.reduce((s, r) => s + lineNet(r.line), 0);
  const invoiceDiscount = discountMode === "PERCENT" ? percentToAmount(netLines, discountInput) : discountInput;
  const totals = calculateTotals({ lines: priced.map((r) => r.line), invoiceDiscount, charges });
  const paid = paidMode === "FULL" ? totals.grandTotal : paidCustom;
  const remaining = round2(totals.grandTotal - paid);
  const newBalance = round2(previousBalance + Math.max(remaining, 0));
  const creditLimitExceeded = !!customer && !isWalkIn && customer.creditLimit > 0 && remaining > 0 && newBalance > customer.creditLimit;

  // Stock available in the selected warehouse, net of quantities already on this bill
  const available = (productId: string) => derived.stockByWarehouse.get(`${productId}|${warehouseId}`)?.qty ?? 0;
  const requested = (productId: string) => lines.filter((l) => l.productId === productId).reduce((s, l) => s + l.qty, 0);

  // ---------- Validation ----------
  const lineIssues = new Map<string, string>();
  const lineWarnings = new Map<string, string>();
  for (const { draft, product, line } of priced) {
    const gross = lineGross(line);
    if (draft.qty <= 0) lineIssues.set(draft.key, "Enter a quantity");
    else if (product.priceBasis === "KG" && !(draft.weightKg && draft.weightKg > 0)) lineIssues.set(draft.key, "Weight is required: this item is sold per kg");
    else if (draft.unitPrice <= 0) lineIssues.set(draft.key, "Enter a rate");
    else if (draft.discount > gross) lineIssues.set(draft.key, "Discount is more than the line amount");
    else if (!settings.allowNegativeStock && requested(product.id) > available(product.id)) lineIssues.set(draft.key, `Only ${formatQty(available(product.id))} ${UNIT_LABELS[product.stockUnit]} in stock here`);
    if (!lineIssues.has(draft.key) && draft.qty > 0) {
      const perUnit = lineNet(line) / draft.qty;
      if (perUnit < product.avgCost) lineWarnings.set(draft.key, "Selling below average cost");
    }
  }
  const errors: string[] = [];
  if (!customer) errors.push("Select a customer (F3).");
  if (lines.length === 0) errors.push("Add at least one item (F4).");
  if (lineIssues.size > 0) errors.push(`Fix ${lineIssues.size} item line${lineIssues.size > 1 ? "s" : ""} marked in red.`);
  if (date > DEMO_TODAY) errors.push("Invoice date cannot be in the future.");
  if (invoiceDiscount < 0 || invoiceDiscount > netLines) errors.push("Invoice discount must be between zero and the item total.");
  if (paid < 0) errors.push("Amount received cannot be negative.");
  if (paid > totals.grandTotal + 0.001) errors.push("Amount received is more than the bill. Record any advance as a separate payment.");
  if (isWalkIn && remaining > 0.001) errors.push("Walk-in sales must be paid in full. Select a khata customer to sell on credit.");
  if (customer?.status === "ON_HOLD" && remaining > 0.001) errors.push("This customer's account is on hold: credit is not allowed. Take full payment or remove the hold.");
  if (paid > 0 && method === "CHEQUE" && !reference.trim()) errors.push("Enter the cheque number as the payment reference.");
  if (paid > 0 && method !== "CASH" && method !== "CHEQUE" && !reference.trim()) errors.push("Enter the transaction ID as the payment reference.");
  const canPost = errors.length === 0;

  // ---------- Line editing ----------
  const addProduct = (p: Product) => {
    if (p.kind !== "STOCK") {
      toast.info("Machine services are billed from a job order", { description: "Open Press Machines → Job Orders to invoice machine work." });
      return;
    }
    if (!p.isActive) {
      toast.error(`${p.name} is inactive and cannot be sold.`);
      return;
    }
    const existing = lines.find((l) => l.productId === p.id);
    if (existing) {
      updateLine(existing.key, { qty: existing.qty + 1 });
      toast.message(`${p.name}: quantity increased to ${formatQty(existing.qty + 1)}`);
      return;
    }
    setLines((ls) => [...ls, { key: crypto.randomUUID(), productId: p.id, qty: 1, weightKg: autoWeight(p, 1), weightTouched: false, unitPrice: p.sellingPrice, discount: 0 }]);
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.qty !== undefined && !next.weightTouched) {
          const p = derived.productById.get(l.productId);
          if (p) next.weightKg = autoWeight(p, patch.qty);
        }
        return next;
      }),
    );
  };

  const removeLine = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));

  const resetAll = () => {
    setLines([]);
    setDiscountInput(0);
    setCharges(0);
    setPaidMode(isWalkIn ? "FULL" : "CUSTOM");
    setPaidCustom(0);
    setReference("");
    setNotes("");
    setAttempted(false);
  };

  const chooseCustomer = (id: string) => {
    setCustomerId(id);
    const c = derived.customerById.get(id);
    // Walk-in pays in full by default; khata customers default to nothing received.
    if (c?.isWalkIn) setPaidMode("FULL");
    else {
      setPaidMode("CUSTOM");
      setPaidCustom(0);
    }
    setTimeout(() => productSearch.current?.focus(), 50);
  };

  const changeMethod = (m: PaymentMethod) => {
    setMethod(m);
    const acc = state.moneyAccounts.find((a) => (m === "CASH" ? a.kind === "CASH" : a.kind === "BANK"));
    if (acc) setAccountId(acc.id);
  };

  const requestPost = () => {
    setAttempted(true);
    if (!canPost) {
      toast.error("The invoice cannot be posted yet", { description: errors[0] });
      return;
    }
    setConfirmOpen(true);
  };

  const post = () => {
    if (!customer || !canPost) return;
    const id = actions.createSalesInvoice(
      {
        date,
        customerId: customer.id,
        customerName: customer.isWalkIn ? "Walk-in Customer" : customer.businessName,
        warehouseId,
        salespersonId,
        lines: priced.map(({ draft, product, line }) => ({
          id: draft.key,
          productId: product.id,
          description: product.name,
          qty: line.qty,
          unit: product.stockUnit,
          weightKg: line.weightKg,
          priceBasis: product.priceBasis,
          unitPrice: line.unitPrice,
          discount: line.discount,
          taxRate,
          unitCost: product.avgCost,
        })),
        invoiceDiscount: totals.invoiceDiscount,
        charges: totals.charges,
        notes: notes.trim(),
        kind: "GOODS",
      },
      paid > 0 ? { amount: round2(paid), method, accountId, reference: reference.trim() } : undefined,
    );
    toast.success("Demo invoice posted", { description: "Saved in this browser session only. It is not a real transaction and disappears when the page is reloaded." });
    router.push(`/sales/invoices/${id}`);
  };

  // ---------- Keyboard shortcuts ----------
  const handlers = useRef({ requestPost, openCustomer: () => setCustomerOpen(true) });
  useEffect(() => {
    handlers.current = { requestPost, openCustomer: () => setCustomerOpen(true) };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F3") {
        e.preventDefault();
        handlers.current.openCustomer();
      } else if (e.key === "F4") {
        e.preventDefault();
        productSearch.current?.focus();
      } else if (e.key === "F9") {
        e.preventDefault();
        handlers.current.requestPost();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Warn before closing the tab with an unsaved bill
  useEffect(() => {
    if (lines.length === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [lines.length]);

  const accounts = state.moneyAccounts.filter((a) => (method === "CASH" ? a.kind === "CASH" : a.kind === "BANK"));
  const salesperson = derived.employeeById.get(salespersonId);
  const documentLines = priced.map(({ product, line }) => ({ ...line, description: product.name, sku: product.sku, unit: product.stockUnit }));

  return (
    <>
      <PageHeader
        title="New Sale"
        breadcrumbs={[{ label: "Sales", href: "/sales" }, { label: "New Sale" }]}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1">
              <Keyboard className="size-3.5" /> Shortcuts:
            </span>
            <span>Customer<Kbd>F3</Kbd></span>
            <span>Find product<Kbd>F4</Kbd></span>
            <span>Post invoice<Kbd>F9</Kbd></span>
          </span>
        }
        meta={<StatusBadge tone="warning" label="Demo mode" />}
        actions={
          <>
            <ConfirmationDialog
              trigger={
                <Button variant="outline" size="sm" disabled={lines.length === 0}>
                  <RotateCcw /> Clear bill
                </Button>
              }
              title="Clear this bill?"
              description="All items, discounts and payment details on this unsaved bill will be removed."
              confirmLabel="Clear bill"
              destructive
              onConfirm={resetAll}
            />
            <FutureFeatureButton feature="Saving a bill as a draft / quotation">
              <Save /> Save draft
            </FutureFeatureButton>
            <Button variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
              <Eye /> Preview bill
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <SectionCard title="Customer & invoice details">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
              <Field label="Customer (F3)" htmlFor="sale-customer" required>
                <CustomerSelector id="sale-customer" value={customerId} onChange={chooseCustomer} open={customerOpen} onOpenChange={setCustomerOpen} />
              </Field>
              <Field label="Invoice date" htmlFor="sale-date" required error={date > DEMO_TODAY ? "Cannot be in the future" : undefined}>
                <Input id="sale-date" type="date" value={date} max={DEMO_TODAY} onChange={(e) => setDate(e.target.value || DEMO_TODAY)} />
              </Field>
              <Field label="Salesperson" htmlFor="sale-person">
                <Select value={salespersonId} onValueChange={setSalespersonId}>
                  <SelectTrigger id="sale-person" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {salesStaff.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Sell from" htmlFor="sale-wh">
                <Select value={warehouseId} onValueChange={setWarehouseId}>
                  <SelectTrigger id="sale-wh" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>

            {customer && !isWalkIn && (
              <div className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 rounded-md border bg-muted/40 px-3 py-2.5 text-xs sm:grid-cols-2 lg:grid-cols-5">
                <Info label="Account">
                  <Link href={`/customers/${customer.id}`} className="font-medium text-primary hover:underline">
                    {customer.code}
                  </Link>{" "}
                  <StatusBadge status={customer.status} className="ms-1" />
                </Info>
                <Info label="Phone">{customer.phone || "—"}</Info>
                <Info label="Current balance">
                  <Money value={previousBalance} className={cn("font-semibold", previousBalance > 0 && "text-destructive")} />
                </Info>
                <Info label="Credit limit">{customer.creditLimit > 0 ? <Money value={customer.creditLimit} decimals={0} /> : "Not set"}</Info>
                <Info label="Terms">{customer.paymentTermsDays ? `${customer.paymentTermsDays} days` : "Cash"}</Info>
              </div>
            )}
            {isWalkIn && <p className="mt-2 text-xs text-muted-foreground">Walk-in cash sale: payment is taken in full. To sell on credit (khata), select the customer&apos;s account.</p>}
            {customer?.status === "ON_HOLD" && (
              <InfoNote tone="warning" className="mt-3">
                This account is <strong>on hold</strong>. Sales are allowed only against full payment until the hold is removed from the customer profile.
              </InfoNote>
            )}
          </SectionCard>

          <SectionCard
            title={`Items${lines.length ? ` (${lines.length})` : ""}`}
            action={<span className="hidden text-xs text-muted-foreground sm:inline">Rates are editable per bill. Weight is auto-calculated until you type the weighed figure.</span>}
            contentClassName="p-0"
          >
            <div className="border-b p-3">
              <ProductSelector ref={productSearch} onSelect={addProduct} placeholder="F4 · Search by name, size (4x8), thickness, SKU or scan barcode…" />
            </div>
            {lines.length === 0 ? (
              <div className="flex flex-col items-center gap-1 px-4 py-12 text-center">
                <ReceiptText className="size-8 text-muted-foreground/50" />
                <p className="text-sm font-medium">No items on this bill</p>
                <p className="text-xs text-muted-foreground">Search above and press Enter to add. Adding the same item again increases its quantity.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                      <th className="w-8 px-3 py-2 text-start font-medium">#</th>
                      <th className="px-2 py-2 text-start font-medium">Item</th>
                      <th className="w-[104px] px-2 py-2 text-start font-medium">Qty</th>
                      <th className="w-[92px] px-2 py-2 text-start font-medium">Weight (kg)</th>
                      <th className="w-[104px] px-2 py-2 text-start font-medium">Rate (Rs)</th>
                      <th className="w-[84px] px-2 py-2 text-start font-medium">Disc. (Rs)</th>
                      <th className="w-[112px] px-2 py-2 text-end font-medium">Amount</th>
                      <th className="w-10 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {priced.map(({ draft, product, line }, i) => {
                      const issue = attempted || draft.qty > 0 ? lineIssues.get(draft.key) : undefined;
                      const warning = lineWarnings.get(draft.key);
                      const stockHere = available(product.id);
                      return (
                        <tr key={draft.key} className={cn("border-b align-top last:border-b-0", issue && "bg-destructive/5")}>
                          <td className="num px-3 py-2.5 text-xs text-muted-foreground">{i + 1}</td>
                          <td className="px-2 py-2">
                            <div className="font-medium leading-snug">{product.name}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                              <span>{product.sku}</span>
                              <span className={cn(stockHere - requested(product.id) < 0 && "font-medium text-destructive")}>
                                In stock: <span className="num">{formatQty(stockHere)}</span> {UNIT_LABELS[product.stockUnit]}
                              </span>
                            </div>
                            {issue && (
                              <p className="mt-1 flex items-center gap-1 text-xs font-medium text-destructive">
                                <CircleAlert className="size-3.5" /> {issue}
                              </p>
                            )}
                            {!issue && warning && (
                              <p className="mt-1 flex items-center gap-1 text-xs text-[oklch(0.5_0.12_60)]">
                                <TriangleAlert className="size-3.5" /> {warning}
                              </p>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-center gap-1.5">
                              <NumberInput aria-label={`Quantity of ${product.name}`} value={draft.qty} onValueChange={(v) => updateLine(draft.key, { qty: v })} className="h-8 w-16" decimals={product.stockUnit === "FT" || product.stockUnit === "KG" ? 2 : 0} />
                              <span className="text-xs text-muted-foreground">{UNIT_LABELS[product.stockUnit]}</span>
                            </div>
                          </td>
                          <td className="px-2 py-2">
                            {product.tracksWeight ? (
                              <>
                                <NumberInput aria-label={`Weight of ${product.name} in kg`} value={draft.weightKg} onValueChange={(v) => updateLine(draft.key, { weightKg: v, weightTouched: true })} className="h-8 w-20" />
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  {draft.weightTouched ? (
                                    <button type="button" className="hover:text-foreground hover:underline" onClick={() => updateLine(draft.key, { weightTouched: false, weightKg: autoWeight(product, draft.qty) })}>
                                      Reset to calculated
                                    </button>
                                  ) : (
                                    "Calculated"
                                  )}
                                </p>
                              </>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            <NumberInput aria-label={`Rate of ${product.name}`} value={draft.unitPrice} onValueChange={(v) => updateLine(draft.key, { unitPrice: v })} className="h-8 w-24" />
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              per {product.priceBasis === "KG" ? "kg" : UNIT_LABELS[product.stockUnit].toLowerCase()}
                              {draft.unitPrice !== product.sellingPrice && (
                                <>
                                  {" · "}
                                  <button type="button" className="hover:text-foreground hover:underline" onClick={() => updateLine(draft.key, { unitPrice: product.sellingPrice })}>
                                    list {formatMoney(product.sellingPrice, { decimals: 0, symbol: "" }).trim()}
                                  </button>
                                </>
                              )}
                            </p>
                          </td>
                          <td className="px-2 py-2">
                            <NumberInput aria-label={`Discount on ${product.name}`} value={draft.discount} onValueChange={(v) => updateLine(draft.key, { discount: v })} className="h-8 w-[72px]" />
                          </td>
                          <td className="px-2 py-2.5 text-end">
                            <Money value={lineNet(line)} className="font-medium" />
                            {line.discount > 0 && <div className="num text-[11px] text-muted-foreground line-through">{formatMoney(lineGross(line), { symbol: "" }).trim()}</div>}
                          </td>
                          <td className="px-2 py-1.5">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button variant="ghost" size="icon-sm" onClick={() => removeLine(draft.key)} aria-label={`Remove ${product.name}`}>
                                  <Trash2 className="text-muted-foreground" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Remove line</TooltipContent>
                            </Tooltip>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t bg-muted/30 text-xs">
                      <td />
                      <td className="px-2 py-2 font-medium">Totals</td>
                      <td className="num px-2 py-2">{formatQty(totals.totalQty)}</td>
                      <td className="num px-2 py-2">{totals.totalWeightKg > 0 ? `${formatQty(totals.totalWeightKg)} kg` : "—"}</td>
                      <td />
                      <td className="num px-2 py-2">{totals.lineDiscounts > 0 ? formatMoney(totals.lineDiscounts, { symbol: "" }).trim() : "—"}</td>
                      <td className="px-2 py-2 text-end">
                        <Money value={netLines} className="font-semibold" />
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </SectionCard>

          <SectionCard title="Notes">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery instructions, vehicle number, cutting details… (printed on the bill)" rows={2} maxLength={300} />
          </SectionCard>
        </div>

        {/* ---------- Bill summary ---------- */}
        <div className="space-y-4 xl:sticky xl:top-16">
          <SectionCard title="Bill summary">
            <dl className="space-y-2 text-sm">
              <Row label={`Subtotal (${lines.length} item${lines.length === 1 ? "" : "s"})`}>
                <Money value={totals.gross} />
              </Row>
              {totals.lineDiscounts > 0 && (
                <Row label="Line discounts" muted>
                  <Money value={-totals.lineDiscounts} />
                </Row>
              )}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Invoice discount</dt>
                <dd className="flex items-center gap-1">
                  <div className="flex rounded-md border p-0.5 text-xs">
                    {(["AMOUNT", "PERCENT"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setDiscountMode(m);
                          setDiscountInput(0);
                        }}
                        className={cn("rounded px-1.5 py-0.5", discountMode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                        aria-pressed={discountMode === m}
                      >
                        {m === "AMOUNT" ? "Rs" : "%"}
                      </button>
                    ))}
                  </div>
                  <NumberInput aria-label="Invoice discount" value={discountInput} onValueChange={setDiscountInput} className="h-8 w-28 text-end" />
                </dd>
              </div>
              {discountMode === "PERCENT" && discountInput > 0 && <p className="-mt-1 text-end text-xs text-muted-foreground">= {formatMoney(invoiceDiscount)}</p>}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Loading / cutting / transport</dt>
                <dd>
                  <NumberInput aria-label="Other charges" value={charges} onValueChange={setCharges} className="h-8 w-28 text-end" />
                </dd>
              </div>
              {totals.tax > 0 && (
                <Row label={`Sales tax (${taxRate}%)`} muted>
                  <Money value={totals.tax} />
                </Row>
              )}
              <div className="flex items-baseline justify-between border-t pt-3">
                <dt className="font-semibold">Grand total</dt>
                <dd>
                  <Money value={totals.grandTotal} className="text-2xl font-bold tracking-tight" />
                </dd>
              </div>
              {totals.totalWeightKg > 0 && (
                <p className="text-end text-xs text-muted-foreground">
                  Total weight <Qty value={totals.totalWeightKg} unit="kg" />
                </p>
              )}
            </dl>
          </SectionCard>

          <SectionCard
            title="Payment received"
            action={
              <div className="flex gap-1">
                <Button type="button" size="sm" variant={paidMode === "FULL" ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setPaidMode("FULL")}>
                  Full
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={paidMode === "CUSTOM" && paidCustom === 0 ? "default" : "outline"}
                  className="h-7 px-2 text-xs"
                  disabled={isWalkIn}
                  onClick={() => {
                    setPaidMode("CUSTOM");
                    setPaidCustom(0);
                  }}
                >
                  On khata
                </Button>
              </div>
            }
          >
            <div className="space-y-3">
              <Field label="Amount received (Rs)" htmlFor="sale-paid">
                <NumberInput
                  id="sale-paid"
                  value={paid}
                  onValueChange={(v) => {
                    setPaidMode("CUSTOM");
                    setPaidCustom(v);
                  }}
                  className="h-10 text-end text-base font-semibold"
                />
              </Field>
              {paid > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Field label="Method" htmlFor="sale-method">
                    <Select value={method} onValueChange={(v) => changeMethod(v as PaymentMethod)}>
                      <SelectTrigger id="sale-method" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {METHODS.map((m) => (
                          <SelectItem key={m} value={m}>
                            {PAYMENT_METHOD_LABELS[m]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Into account" htmlFor="sale-account">
                    <Select value={accountId} onValueChange={setAccountId}>
                      <SelectTrigger id="sale-account" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  {method !== "CASH" && (
                    <Field label={method === "CHEQUE" ? "Cheque number" : "Transaction ID"} htmlFor="sale-ref" className="col-span-2" required>
                      <Input id="sale-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={40} />
                    </Field>
                  )}
                </div>
              )}

              <dl className="space-y-1.5 border-t pt-3 text-sm">
                <Row label="Balance on this bill">
                  <Money value={Math.max(remaining, 0)} className={cn("font-semibold", remaining > 0.001 && "text-destructive")} />
                </Row>
                {!isWalkIn && customer && (
                  <>
                    <Row label="Previous khata balance" muted>
                      <Money value={previousBalance} />
                    </Row>
                    <Row label="New khata balance">
                      <Money value={newBalance} className="font-semibold" />
                    </Row>
                  </>
                )}
              </dl>
              {creditLimitExceeded && customer && (
                <InfoNote tone="warning">
                  New balance exceeds the credit limit of <strong>{formatMoney(customer.creditLimit, { decimals: 0 })}</strong> by {formatMoney(newBalance - customer.creditLimit, { decimals: 0 })}. You can still post; the owner sees this in the outstanding report.
                </InfoNote>
              )}
            </div>
          </SectionCard>

          {attempted && errors.length > 0 && (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive">
              <p className="mb-1 font-semibold">Before posting:</p>
              <ul className="list-disc space-y-0.5 ps-4">
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button size="lg" className="h-11 text-base" onClick={requestPost}>
              <ReceiptText /> Post invoice <Kbd>F9</Kbd>
            </Button>
            <Button size="lg" variant="outline" className="h-11" onClick={() => setPreviewOpen(true)} aria-label="Preview bill">
              <Printer />
            </Button>
          </div>
          <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
            Demo mode: posting updates stock, the khata and the accounts in this browser session only. Nothing is saved to a server.
          </p>
        </div>
      </div>

      {/* Preview */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Bill preview</DialogTitle>
            <DialogDescription>How the printed invoice will look. The invoice number is assigned when the bill is posted.</DialogDescription>
          </DialogHeader>
          <div className="rounded-md border">
            <InvoiceDocument
              number="Assigned on posting"
              date={date}
              customer={customer}
              customerName={customer ? (customer.isWalkIn ? "Walk-in Customer" : customer.businessName) : "—"}
              salesperson={salesperson?.name}
              lines={documentLines}
              invoiceDiscount={totals.invoiceDiscount}
              charges={totals.charges}
              paid={paid}
              previousBalance={customer && !isWalkIn ? previousBalance : null}
              notes={notes}
              status="DRAFT"
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Post confirmation */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Post this invoice?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>A posted invoice cannot be edited. Mistakes are corrected by cancelling it (with a reason) or by a sales return.</p>
                <dl className="space-y-1 rounded-md border bg-muted/40 p-3 text-foreground">
                  <Row label="Customer">{customer ? (customer.isWalkIn ? "Walk-in Customer" : customer.businessName) : "—"}</Row>
                  <Row label="Items">{lines.length}</Row>
                  <Row label="Grand total">
                    <Money value={totals.grandTotal} className="font-semibold" />
                  </Row>
                  <Row label={`Received${paid > 0 ? ` (${PAYMENT_METHOD_LABELS[method]})` : ""}`}>
                    <Money value={paid} />
                  </Row>
                  {!isWalkIn && (
                    <Row label="Added to khata">
                      <Money value={Math.max(remaining, 0)} className={cn(remaining > 0 && "text-destructive")} />
                    </Row>
                  )}
                </dl>
                {creditLimitExceeded && <p className="text-xs text-[oklch(0.5_0.12_60)]">Warning: credit limit will be exceeded.</p>}
                {lineWarnings.size > 0 && <p className="text-xs text-[oklch(0.5_0.12_60)]">Warning: {lineWarnings.size} item(s) priced below average cost.</p>}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Back to bill</AlertDialogCancel>
            <AlertDialogAction onClick={post} autoFocus>
              Post invoice (demo)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Row({ label, children, muted }: { label: string; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", muted && "text-muted-foreground")}>
      <dt className={cn(!muted && "text-muted-foreground")}>{label}</dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate">{children}</div>
    </div>
  );
}
