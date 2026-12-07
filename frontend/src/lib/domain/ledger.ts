import type { DataState } from "@/lib/data/state";
import type { ISODate } from "@/types/domain";
import { DEMO_TODAY, daysBetween } from "./dates";
import { invoiceTotals, purchaseTotals } from "./invoice";
import { round2, sum } from "./money";

/**
 * Customer khata and supplier ledger.
 *
 * The balance is never typed in. It is always calculated from the documents
 * (in the real system: from journal lines on the receivable/payable control account).
 *
 * Customer balance  > 0  → the customer owes Ittehad.
 * Supplier balance  > 0  → Ittehad owes the supplier.
 */

export type LedgerEntryKind =
  | "OPENING"
  | "INVOICE"
  | "PAYMENT"
  | "REFUND"
  | "RETURN"
  | "CANCELLATION"
  | "PURCHASE"
  | "PURCHASE_RETURN";

export interface LedgerEntry {
  id: string;
  date: ISODate;
  kind: LedgerEntryKind;
  number: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  href: string | null;
  /** Ordering within the same day */
  order: number;
  /** For credits tied to one document (payment with a bill, return, cancellation): the entry id they settle first */
  appliesTo?: string;
}

function finalize(entries: Omit<LedgerEntry, "balance">[], sign: 1 | -1): LedgerEntry[] {
  entries.sort((a, b) => (a.date === b.date ? a.order - b.order : a.date < b.date ? -1 : 1));
  let balance = 0;
  return entries.map((e) => {
    balance = round2(balance + sign * (e.debit - e.credit));
    return { ...e, balance };
  });
}

export function returnValue(r: { lines: Array<{ qty: number; unitPrice: number }> }): number {
  return sum(r.lines, (l) => l.qty * l.unitPrice);
}

export function customerLedger(state: DataState, customerId: string): LedgerEntry[] {
  const customer = state.customers.find((c) => c.id === customerId);
  const entries: Omit<LedgerEntry, "balance">[] = [];
  if (customer && customer.openingBalance !== 0) {
    entries.push({
      id: `open-${customer.id}`,
      date: customer.openingDate,
      kind: "OPENING",
      number: "OPENING",
      description: "Opening balance brought forward",
      debit: Math.max(customer.openingBalance, 0),
      credit: Math.max(-customer.openingBalance, 0),
      href: null,
      order: 0,
    });
  }
  for (const inv of state.salesInvoices) {
    if (inv.customerId !== customerId || inv.status === "DRAFT") continue;
    const total = invoiceTotals(inv).grandTotal;
    entries.push({
      id: `inv-${inv.id}`,
      date: inv.date,
      kind: "INVOICE",
      number: inv.number,
      description: inv.kind === "MACHINE_SERVICE" ? "Press machine service invoice" : `Sales invoice (${inv.lines.length} item${inv.lines.length === 1 ? "" : "s"})`,
      debit: total,
      credit: 0,
      href: `/sales/invoices/${inv.id}`,
      order: 1,
    });
    if (inv.status === "CANCELLED") {
      entries.push({
        id: `cxl-${inv.id}`,
        date: inv.date,
        kind: "CANCELLATION",
        number: inv.number,
        description: `Invoice cancelled — ${inv.cancelReason ?? "reversal"}`,
        debit: 0,
        credit: total,
        href: `/sales/invoices/${inv.id}`,
        order: 4,
        appliesTo: `inv-${inv.id}`,
      });
    }
  }
  for (const r of state.salesReturns) {
    if (r.customerId !== customerId) continue;
    entries.push({
      id: `ret-${r.id}`,
      date: r.date,
      kind: "RETURN",
      number: r.number,
      description: `Sales return — ${r.reason}`,
      debit: 0,
      credit: returnValue(r),
      href: `/sales/returns`,
      order: 3,
      appliesTo: `inv-${r.invoiceId}`,
    });
  }
  for (const p of state.payments) {
    if (p.partyType !== "CUSTOMER" || p.partyId !== customerId) continue;
    const isReceipt = p.direction === "RECEIPT";
    entries.push({
      id: `pay-${p.id}`,
      date: p.date,
      kind: isReceipt ? "PAYMENT" : "REFUND",
      number: p.number,
      description: isReceipt ? `Payment received${p.reference ? ` — ${p.reference}` : ""}` : "Refund paid to customer",
      debit: isReceipt ? 0 : p.amount,
      credit: isReceipt ? p.amount : 0,
      href: `/sales/payments`,
      order: 2,
      appliesTo: isReceipt && p.documentId ? `inv-${p.documentId}` : undefined,
    });
  }
  return finalize(entries, 1);
}

export function supplierLedger(state: DataState, supplierId: string): LedgerEntry[] {
  const supplier = state.suppliers.find((s) => s.id === supplierId);
  const entries: Omit<LedgerEntry, "balance">[] = [];
  if (supplier && supplier.openingBalance !== 0) {
    entries.push({
      id: `open-${supplier.id}`,
      date: supplier.openingDate,
      kind: "OPENING",
      number: "OPENING",
      description: "Opening balance brought forward",
      debit: Math.max(-supplier.openingBalance, 0),
      credit: Math.max(supplier.openingBalance, 0),
      href: null,
      order: 0,
    });
  }
  for (const p of state.purchases) {
    if (p.supplierId !== supplierId || p.status === "DRAFT") continue;
    const total = purchaseTotals(p).grandTotal;
    entries.push({
      id: `pur-${p.id}`,
      date: p.date,
      kind: "PURCHASE",
      number: p.number,
      description: `Purchase bill ${p.supplierBillNo}`,
      debit: 0,
      credit: total,
      href: `/purchases/${p.id}`,
      order: 1,
    });
    if (p.status === "CANCELLED") {
      entries.push({
        id: `pcx-${p.id}`,
        date: p.date,
        kind: "CANCELLATION",
        number: p.number,
        description: "Purchase cancelled (reversal)",
        debit: total,
        credit: 0,
        href: `/purchases/${p.id}`,
        order: 4,
        appliesTo: `pur-${p.id}`,
      });
    }
  }
  for (const r of state.purchaseReturns) {
    if (r.supplierId !== supplierId) continue;
    entries.push({
      id: `pret-${r.id}`,
      date: r.date,
      kind: "PURCHASE_RETURN",
      number: r.number,
      description: `Purchase return — ${r.reason}`,
      debit: returnValue(r),
      credit: 0,
      href: `/purchases/returns`,
      order: 3,
      appliesTo: `pur-${r.purchaseId}`,
    });
  }
  for (const p of state.payments) {
    if (p.partyType !== "SUPPLIER" || p.partyId !== supplierId) continue;
    entries.push({
      id: `pay-${p.id}`,
      date: p.date,
      kind: "PAYMENT",
      number: p.number,
      description: `Payment made${p.reference ? ` — ${p.reference}` : ""}`,
      debit: p.direction === "DISBURSEMENT" ? p.amount : 0,
      credit: p.direction === "RECEIPT" ? p.amount : 0,
      href: `/purchases`,
      order: 2,
      appliesTo: p.direction === "DISBURSEMENT" && p.documentId ? `pur-${p.documentId}` : undefined,
    });
  }
  // Supplier balance increases with credits (bills), so the sign is reversed.
  return finalize(entries, -1);
}

export function closingBalance(entries: readonly LedgerEntry[]): number {
  return entries.length ? entries[entries.length - 1].balance : 0;
}

/** Balance as of the day before `from`, for statements. */
export function openingBalanceFor(entries: readonly LedgerEntry[], from: ISODate): number {
  let bal = 0;
  for (const e of entries) {
    if (e.date >= from) break;
    bal = e.balance;
  }
  return bal;
}

export interface AgingBuckets {
  current: number;
  d31_60: number;
  d61_90: number;
  over90: number;
  total: number;
}

export interface PartyPosition {
  balance: number;
  totalDebit: number;
  totalCredit: number;
  aging: AgingBuckets;
  lastActivity: ISODate | null;
}

/**
 * Allocation of credits to open debits:
 *  1. A credit tied to one document (payment taken with a bill, a return, a
 *     cancellation) settles that document first.
 *  2. Everything else, and any excess from step 1, settles the oldest debits
 *     first (FIFO).
 * Gives each party's balance, ageing buckets and each document's outstanding
 * amount. Choosing invoices manually when receiving a payment on account is a
 * planned feature; until then FIFO is the documented rule.
 */
export function analyseLedger(entries: readonly LedgerEntry[], today: ISODate = DEMO_TODAY) {
  const open: Array<{ id: string; date: ISODate; remaining: number }> = [];
  const openById = new Map<string, { id: string; date: ISODate; remaining: number }>();
  let totalDebit = 0;
  let totalCredit = 0;
  for (const e of entries) {
    totalDebit += e.debit;
    totalCredit += e.credit;
    if (e.debit > 0) {
      const item = { id: e.id, date: e.date, remaining: e.debit };
      open.push(item);
      openById.set(e.id, item);
    }
  }
  let credit = 0;
  for (const e of entries) {
    if (e.credit <= 0) continue;
    const target = e.appliesTo ? openById.get(e.appliesTo) : undefined;
    let left = e.credit;
    if (target) {
      const used = Math.min(target.remaining, left);
      target.remaining = round2(target.remaining - used);
      left = round2(left - used);
    }
    credit = round2(credit + left);
  }
  for (const d of open) {
    const used = Math.min(d.remaining, credit);
    d.remaining = round2(d.remaining - used);
    credit = round2(credit - used);
  }
  const aging: AgingBuckets = { current: 0, d31_60: 0, d61_90: 0, over90: 0, total: 0 };
  const outstandingByEntry = new Map<string, number>();
  for (const d of open) {
    if (d.remaining <= 0) continue;
    outstandingByEntry.set(d.id, d.remaining);
    const age = daysBetween(d.date, today);
    if (age <= 30) aging.current += d.remaining;
    else if (age <= 60) aging.d31_60 += d.remaining;
    else if (age <= 90) aging.d61_90 += d.remaining;
    else aging.over90 += d.remaining;
  }
  aging.current = round2(aging.current);
  aging.d31_60 = round2(aging.d31_60);
  aging.d61_90 = round2(aging.d61_90);
  aging.over90 = round2(aging.over90);
  aging.total = round2(aging.current + aging.d31_60 + aging.d61_90 + aging.over90 - credit);
  const position: PartyPosition = {
    balance: closingBalance(entries),
    totalDebit: round2(totalDebit),
    totalCredit: round2(totalCredit),
    aging,
    lastActivity: entries.length ? entries[entries.length - 1].date : null,
  };
  return { position, outstandingByEntry };
}

export interface ReceivablesSnapshot {
  byCustomer: Map<string, PartyPosition>;
  /** Outstanding amount per sales invoice id (FIFO) */
  invoiceOutstanding: Map<string, number>;
  total: number;
}

export function receivables(state: DataState): ReceivablesSnapshot {
  const byCustomer = new Map<string, PartyPosition>();
  const invoiceOutstanding = new Map<string, number>();
  let total = 0;
  for (const c of state.customers) {
    const entries = customerLedger(state, c.id);
    const { position, outstandingByEntry } = analyseLedger(entries);
    byCustomer.set(c.id, position);
    total += position.balance;
    for (const [entryId, amount] of outstandingByEntry) {
      if (entryId.startsWith("inv-")) invoiceOutstanding.set(entryId.slice(4), amount);
    }
  }
  return { byCustomer, invoiceOutstanding, total: round2(total) };
}

export interface PayablesSnapshot {
  bySupplier: Map<string, PartyPosition>;
  purchaseOutstanding: Map<string, number>;
  total: number;
}

export function payables(state: DataState): PayablesSnapshot {
  const bySupplier = new Map<string, PartyPosition>();
  const purchaseOutstanding = new Map<string, number>();
  let total = 0;
  for (const s of state.suppliers) {
    // Mirror the supplier ledger so "credit" (bills) become the open items.
    const entries = supplierLedger(state, s.id).map((e) => ({ ...e, debit: e.credit, credit: e.debit }));
    const { position, outstandingByEntry } = analyseLedger(entries);
    position.balance = closingBalance(supplierLedger(state, s.id));
    bySupplier.set(s.id, position);
    total += position.balance;
    for (const [entryId, amount] of outstandingByEntry) {
      if (entryId.startsWith("pur-")) purchaseOutstanding.set(entryId.slice(4), amount);
    }
  }
  return { bySupplier, purchaseOutstanding, total: round2(total) };
}
