/**
 * Read-side calculations shared by pages (the frontend equivalent of the backend's
 * reporting views). Pure functions of state + derived data.
 */
import type { DataState } from "./state";
import type { Derived } from "./store";
import { addMonths, isWithin, monthKey, monthLabel, previousPeriod, type DateRange } from "@/lib/domain/dates";
import { invoiceCost, invoiceTotals, lineNet, purchaseTotals } from "@/lib/domain/invoice";
import { balanceOf, profitAndLoss } from "@/lib/domain/journal";
import { round2, sum } from "@/lib/domain/money";
import { stockValue } from "@/lib/domain/stock";
import type { Expense, Payment, PurchaseInvoice, SalesInvoice } from "@/types/domain";

export type PaymentState = "PAID" | "PARTIAL" | "UNPAID" | "CANCELLED";

export interface InvoiceRow {
  invoice: SalesInvoice;
  total: number;
  paid: number;
  outstanding: number;
  paymentState: PaymentState;
  cost: number;
  profit: number;
}

/** Outstanding comes from FIFO allocation of the customer's khata (see ledger.ts). */
export function invoiceRow(invoice: SalesInvoice, derived: Derived): InvoiceRow {
  const total = invoiceTotals(invoice).grandTotal;
  const cost = invoiceCost(invoice);
  if (invoice.status === "CANCELLED") return { invoice, total, paid: 0, outstanding: 0, paymentState: "CANCELLED", cost, profit: 0 };
  const outstanding = derived.receivables.invoiceOutstanding.get(invoice.id) ?? 0;
  const paid = round2(total - outstanding);
  const paymentState: PaymentState = outstanding <= 0.5 ? "PAID" : paid > 0.5 ? "PARTIAL" : "UNPAID";
  const net = sum(invoice.lines, lineNet) - invoice.invoiceDiscount;
  return { invoice, total, paid, outstanding, paymentState, cost, profit: round2(net - cost) };
}

export function purchaseRow(purchase: PurchaseInvoice, derived: Derived) {
  const total = purchaseTotals(purchase).grandTotal;
  const outstanding = purchase.status === "CANCELLED" ? 0 : (derived.payables.purchaseOutstanding.get(purchase.id) ?? 0);
  const paid = round2(total - outstanding);
  const paymentState: PaymentState = purchase.status === "CANCELLED" ? "CANCELLED" : outstanding <= 0.5 ? "PAID" : paid > 0.5 ? "PARTIAL" : "UNPAID";
  return { purchase, total, outstanding, paid, paymentState };
}

export function inventoryValue(state: DataState, derived: Derived): number {
  let v = 0;
  for (const p of state.products) if (p.kind === "STOCK") v += stockValue(p, derived.stock.get(p.id)?.qty ?? 0);
  return round2(v);
}

export function lowStockProducts(state: DataState, derived: Derived) {
  return state.products
    .filter((p) => p.kind === "STOCK" && p.isActive && (derived.stock.get(p.id)?.qty ?? 0) <= p.minStock)
    .map((p) => ({ product: p, qty: derived.stock.get(p.id)?.qty ?? 0 }))
    .sort((a, b) => a.qty / Math.max(a.product.minStock, 1) - b.qty / Math.max(b.product.minStock, 1));
}

export function cashAndBank(state: DataState, derived: Derived, asOf?: string) {
  const range = asOf ? { to: asOf } : undefined;
  const accounts = state.moneyAccounts.map((a) => ({ account: a, balance: balanceOf(derived.journal, a.code, range) }));
  return {
    accounts,
    cash: round2(accounts.filter((a) => a.account.kind === "CASH").reduce((s, a) => s + a.balance, 0)),
    bank: round2(accounts.filter((a) => a.account.kind === "BANK").reduce((s, a) => s + a.balance, 0)),
  };
}

export interface PeriodMetrics {
  invoiceCount: number;
  netRevenue: number;
  grossProfit: number;
  netProfit: number;
  expenses: number;
  purchases: number;
  receipts: number;
  payments: number;
  machineRevenue: number;
}

export function periodMetrics(state: DataState, derived: Derived, range: DateRange): PeriodMetrics {
  const pl = profitAndLoss(derived.journal, state.ledgerAccounts, range);
  const inRange = <T extends { date: string }>(xs: readonly T[]) => xs.filter((x) => isWithin(x.date, range));
  const invoices = inRange(state.salesInvoices).filter((i) => i.status === "POSTED");
  const pays = inRange(state.payments);
  return {
    invoiceCount: invoices.length,
    netRevenue: pl.netRevenue,
    grossProfit: pl.grossProfit,
    netProfit: pl.netProfit,
    expenses: sum(inRange(state.expenses), (e: Expense) => e.amount),
    purchases: sum(inRange(state.purchases).filter((p) => p.status === "POSTED"), (p) => purchaseTotals(p).grandTotal),
    receipts: sum(pays.filter((p: Payment) => p.direction === "RECEIPT"), (p) => p.amount),
    payments: sum(pays.filter((p: Payment) => p.direction === "DISBURSEMENT" && p.partyType === "SUPPLIER"), (p) => p.amount),
    machineRevenue: sum(pl.revenueLines.filter((l) => l.code.startsWith("42")), (l) => l.amount),
  };
}

export function compareMetrics(state: DataState, derived: Derived, range: DateRange) {
  return { current: periodMetrics(state, derived, range), previous: periodMetrics(state, derived, previousPeriod(range)) };
}

/** Month-by-month revenue, gross profit, net profit and expenses for the last `months` months up to `to`. */
export function monthlySeries(state: DataState, derived: Derived, to: string, months = 6) {
  const out: Array<{ month: string; revenue: number; grossProfit: number; netProfit: number; expenses: number; purchases: number }> = [];
  for (let i = months - 1; i >= 0; i--) {
    const first = addMonths(to, -i);
    const key = monthKey(first);
    const last = i === 0 ? to : addMonths(first, 1);
    const range = { from: first, to: i === 0 ? to : lastDayBefore(last) };
    const pl = profitAndLoss(derived.journal, state.ledgerAccounts, range);
    out.push({
      month: monthLabel(key),
      revenue: pl.netRevenue,
      grossProfit: pl.grossProfit,
      netProfit: pl.netProfit,
      expenses: pl.totalExpenses,
      purchases: sum(state.purchases.filter((p) => p.status === "POSTED" && isWithin(p.date, range)), (p) => purchaseTotals(p).grandTotal),
    });
  }
  return out;
}

function lastDayBefore(firstOfNextMonth: string): string {
  const [y, m] = firstOfNextMonth.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 0));
  return d.toISOString().slice(0, 10);
}

/** Best-selling products in a period by revenue, with quantity and gross profit. */
export function topProducts(state: DataState, derived: Derived, range: DateRange, limit = 10) {
  const map = new Map<string, { qty: number; revenue: number; cost: number }>();
  for (const inv of state.salesInvoices) {
    if (inv.status !== "POSTED" || inv.kind !== "GOODS" || !isWithin(inv.date, range)) continue;
    for (const l of inv.lines) {
      const cur = map.get(l.productId) ?? { qty: 0, revenue: 0, cost: 0 };
      cur.qty += l.qty;
      cur.revenue += lineNet(l);
      cur.cost += l.qty * l.unitCost;
      map.set(l.productId, cur);
    }
  }
  return [...map.entries()]
    .map(([productId, v]) => ({ product: derived.productById.get(productId)!, qty: v.qty, revenue: round2(v.revenue), profit: round2(v.revenue - v.cost) }))
    .filter((r) => r.product)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

export function salesByCategory(state: DataState, derived: Derived, range: DateRange) {
  const map = new Map<string, number>();
  for (const inv of state.salesInvoices) {
    if (inv.status !== "POSTED" || !isWithin(inv.date, range)) continue;
    for (const l of inv.lines) {
      const product = derived.productById.get(l.productId);
      const cat = derived.categoryById.get(product?.categoryId ?? "");
      const root = cat?.parentId ? derived.categoryById.get(cat.parentId) : cat;
      const name = root?.name ?? "Other";
      map.set(name, (map.get(name) ?? 0) + lineNet(l));
    }
  }
  return [...map.entries()].map(([name, value]) => ({ name, value: round2(value) })).sort((a, b) => b.value - a.value);
}
