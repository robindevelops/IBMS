import type { DataState } from "@/lib/data/state";
import type { ISODate, JournalEntry, JournalLine, LedgerAccount } from "@/types/domain";
import type { DateRange } from "./dates";
import { invoiceCost, invoiceTotals, lineNet, purchaseTotals } from "./invoice";
import { returnValue } from "./ledger";
import { round2 } from "./money";

/**
 * Double-entry view of every document.
 *
 * In the real system the backend's general-ledger engine writes these entries when a
 * document is posted, and the database refuses any entry whose debits ≠ credits.
 * Here they are derived from the mock documents so that every report (trial balance,
 * P&L, cash, receivables) is consistent with the documents shown on screen.
 */

export const ACCOUNTS = {
  AR: "1300",
  INVENTORY: "1400",
  AP: "2100",
  TAX_PAYABLE: "2300",
  OPENING_EQUITY: "3900",
  SALES_DISCOUNTS_RETURNS: "4190",
  OTHER_INCOME: "4300",
  COGS: "5100",
  SHRINKAGE: "5200",
} as const;

function entry(
  id: string,
  date: ISODate,
  sourceType: string,
  sourceId: string,
  sourceNumber: string,
  memo: string,
  lines: JournalLine[],
): JournalEntry {
  const clean = lines.filter((l) => l.debit !== 0 || l.credit !== 0).map((l) => ({ ...l, debit: round2(l.debit), credit: round2(l.credit) }));
  return { id, number: "", date, sourceType, sourceId, sourceNumber, memo, lines: clean };
}

function reverse(e: JournalEntry, memo: string): JournalEntry {
  return {
    ...e,
    id: `${e.id}-rev`,
    memo,
    lines: e.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })),
  };
}

export function deriveJournal(state: DataState): JournalEntry[] {
  const out: JournalEntry[] = [];
  const productById = new Map(state.products.map((p) => [p.id, p]));
  const categoryById = new Map(state.categories.map((c) => [c.id, c]));
  const machineIncome = (machineId: string | undefined) => {
    const idx = state.machines.findIndex((m) => m.id === machineId);
    return idx >= 0 ? `42${String(idx + 1).padStart(2, "0")}` : "4200";
  };

  // Opening balances (go-live)
  for (const c of state.customers) {
    if (c.openingBalance === 0) continue;
    out.push(
      entry(`je-open-c-${c.id}`, c.openingDate, "OPENING", c.id, "OPENING", `Opening balance — ${c.name}`, [
        { accountCode: ACCOUNTS.AR, debit: Math.max(c.openingBalance, 0), credit: Math.max(-c.openingBalance, 0), partyId: c.id },
        { accountCode: ACCOUNTS.OPENING_EQUITY, debit: Math.max(-c.openingBalance, 0), credit: Math.max(c.openingBalance, 0) },
      ]),
    );
  }
  for (const s of state.suppliers) {
    if (s.openingBalance === 0) continue;
    out.push(
      entry(`je-open-s-${s.id}`, s.openingDate, "OPENING", s.id, "OPENING", `Opening balance — ${s.name}`, [
        { accountCode: ACCOUNTS.OPENING_EQUITY, debit: s.openingBalance, credit: 0 },
        { accountCode: ACCOUNTS.AP, debit: 0, credit: s.openingBalance, partyId: s.id },
      ]),
    );
  }
  for (const a of state.moneyAccounts) {
    if (a.openingBalance === 0) continue;
    out.push(
      entry(`je-open-a-${a.id}`, "2026-06-01", "OPENING", a.id, "OPENING", `Opening balance — ${a.name}`, [
        { accountCode: a.code, debit: a.openingBalance, credit: 0 },
        { accountCode: ACCOUNTS.OPENING_EQUITY, debit: 0, credit: a.openingBalance },
      ]),
    );
  }
  const openingStockValue = round2(state.openingStock.reduce((acc, o) => acc + o.qty * o.unitCost, 0));
  if (openingStockValue > 0) {
    out.push(
      entry("je-open-stock", state.openingStock[0]?.date ?? "2026-06-01", "OPENING", "stock", "OPENING", "Opening stock at cost", [
        { accountCode: ACCOUNTS.INVENTORY, debit: openingStockValue, credit: 0 },
        { accountCode: ACCOUNTS.OPENING_EQUITY, debit: 0, credit: openingStockValue },
      ]),
    );
  }

  // Sales invoices
  for (const inv of state.salesInvoices) {
    if (inv.status === "DRAFT") continue;
    const totals = invoiceTotals(inv);
    const lines: JournalLine[] = [{ accountCode: ACCOUNTS.AR, debit: totals.grandTotal, credit: 0, partyId: inv.customerId }];
    const revenueByAccount = new Map<string, number>();
    for (const l of inv.lines) {
      const product = productById.get(l.productId);
      const account = product?.kind === "SERVICE" ? machineIncome(product.machineId) : (categoryById.get(product?.categoryId ?? "")?.salesAccountCode ?? "4120");
      revenueByAccount.set(account, (revenueByAccount.get(account) ?? 0) + lineNet(l));
    }
    for (const [accountCode, amount] of revenueByAccount) lines.push({ accountCode, debit: 0, credit: amount });
    if (totals.invoiceDiscount > 0) lines.push({ accountCode: ACCOUNTS.SALES_DISCOUNTS_RETURNS, debit: totals.invoiceDiscount, credit: 0 });
    if (totals.tax > 0) lines.push({ accountCode: ACCOUNTS.TAX_PAYABLE, debit: 0, credit: totals.tax });
    if (totals.charges > 0) lines.push({ accountCode: ACCOUNTS.OTHER_INCOME, debit: 0, credit: totals.charges });
    const cost = invoiceCost({ lines: inv.lines.filter((l) => productById.get(l.productId)?.kind === "STOCK") });
    if (cost > 0) {
      lines.push({ accountCode: ACCOUNTS.COGS, debit: cost, credit: 0 });
      lines.push({ accountCode: ACCOUNTS.INVENTORY, debit: 0, credit: cost });
    }
    const e = entry(`je-${inv.id}`, inv.date, "SALES_INVOICE", inv.id, inv.number, `Sale to ${inv.customerName}`, lines);
    out.push(e);
    if (inv.status === "CANCELLED") out.push(reverse(e, `Cancellation of ${inv.number}`));
  }

  // Sales returns: reverse revenue at return value and COGS at original cost
  for (const r of state.salesReturns) {
    const value = returnValue(r);
    const cost = round2(r.lines.reduce((a, l) => a + l.qty * l.unitCost, 0));
    out.push(
      entry(`je-${r.id}`, r.date, "SALES_RETURN", r.id, r.number, `Sales return — ${r.reason}`, [
        { accountCode: ACCOUNTS.SALES_DISCOUNTS_RETURNS, debit: value, credit: 0 },
        { accountCode: ACCOUNTS.AR, debit: 0, credit: value, partyId: r.customerId },
        { accountCode: ACCOUNTS.INVENTORY, debit: cost, credit: 0 },
        { accountCode: ACCOUNTS.COGS, debit: 0, credit: cost },
      ]),
    );
  }

  // Purchases
  for (const p of state.purchases) {
    if (p.status === "DRAFT") continue;
    const { grandTotal } = purchaseTotals(p);
    const e = entry(`je-${p.id}`, p.date, "PURCHASE", p.id, p.number, `Purchase bill ${p.supplierBillNo}`, [
      { accountCode: ACCOUNTS.INVENTORY, debit: grandTotal, credit: 0 },
      { accountCode: ACCOUNTS.AP, debit: 0, credit: grandTotal, partyId: p.supplierId },
    ]);
    out.push(e);
    if (p.status === "CANCELLED") out.push(reverse(e, `Cancellation of ${p.number}`));
  }
  for (const r of state.purchaseReturns) {
    const value = returnValue(r);
    out.push(
      entry(`je-${r.id}`, r.date, "PURCHASE_RETURN", r.id, r.number, `Purchase return — ${r.reason}`, [
        { accountCode: ACCOUNTS.AP, debit: value, credit: 0, partyId: r.supplierId },
        { accountCode: ACCOUNTS.INVENTORY, debit: 0, credit: value },
      ]),
    );
  }

  // Payments
  const accountCodeById = new Map(state.moneyAccounts.map((a) => [a.id, a.code]));
  for (const p of state.payments) {
    const cashAccount = accountCodeById.get(p.accountId) ?? "1100";
    const partyAccount = p.partyType === "CUSTOMER" ? ACCOUNTS.AR : ACCOUNTS.AP;
    const inflow = p.direction === "RECEIPT";
    out.push(
      entry(`je-${p.id}`, p.date, "PAYMENT", p.id, p.number, `${inflow ? "Receipt" : "Payment"} ${p.reference}`.trim(), [
        { accountCode: cashAccount, debit: inflow ? p.amount : 0, credit: inflow ? 0 : p.amount },
        { accountCode: partyAccount, debit: inflow ? 0 : p.amount, credit: inflow ? p.amount : 0, partyId: p.partyId },
      ]),
    );
  }

  // Transfers between own accounts
  for (const t of state.transfers) {
    out.push(
      entry(`je-${t.id}`, t.date, "TRANSFER", t.id, t.number, `Transfer ${t.reference}`.trim(), [
        { accountCode: accountCodeById.get(t.toAccountId) ?? "1201", debit: t.amount, credit: 0 },
        { accountCode: accountCodeById.get(t.fromAccountId) ?? "1100", debit: 0, credit: t.amount },
      ]),
    );
  }

  // Expenses
  const expenseAccount = new Map(state.expenseCategories.map((c) => [c.id, c.accountCode]));
  for (const x of state.expenses) {
    out.push(
      entry(`je-${x.id}`, x.date, "EXPENSE", x.id, x.number, x.description, [
        { accountCode: expenseAccount.get(x.categoryId) ?? "6190", debit: x.amount, credit: 0 },
        { accountCode: accountCodeById.get(x.accountId) ?? "1100", debit: 0, credit: x.amount },
      ]),
    );
  }

  // Posted stock adjustments
  for (const adj of state.adjustments) {
    if (adj.status !== "POSTED") continue;
    const value = round2(adj.lines.reduce((a, l) => a + l.qty * (productById.get(l.productId)?.avgCost ?? 0), 0));
    if (value === 0) continue;
    const loss = value < 0;
    out.push(
      entry(`je-${adj.id}`, adj.date, "STOCK_ADJUSTMENT", adj.id, adj.number, `Stock adjustment — ${adj.reason.toLowerCase()}`, [
        { accountCode: ACCOUNTS.SHRINKAGE, debit: loss ? -value : 0, credit: loss ? 0 : value },
        { accountCode: ACCOUNTS.INVENTORY, debit: loss ? 0 : value, credit: loss ? -value : 0 },
      ]),
    );
  }

  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  out.forEach((e, i) => {
    e.number = `JE-${e.date.slice(0, 4)}-${String(i + 1).padStart(5, "0")}`;
  });
  return out;
}

export function isBalanced(e: JournalEntry): boolean {
  const d = round2(e.lines.reduce((a, l) => a + l.debit, 0));
  const c = round2(e.lines.reduce((a, l) => a + l.credit, 0));
  return d === c;
}

export interface AccountBalance {
  account: LedgerAccount;
  debit: number;
  credit: number;
  /** Natural-sign balance: positive = normal balance for the account type */
  balance: number;
}

function isDebitNormal(type: LedgerAccount["type"]): boolean {
  return type === "ASSET" || type === "EXPENSE";
}

export function accountBalances(
  entries: readonly JournalEntry[],
  accounts: readonly LedgerAccount[],
  range?: Partial<DateRange>,
): AccountBalance[] {
  const totals = new Map<string, { debit: number; credit: number }>();
  for (const e of entries) {
    if (range?.from && e.date < range.from) continue;
    if (range?.to && e.date > range.to) continue;
    for (const l of e.lines) {
      const t = totals.get(l.accountCode) ?? { debit: 0, credit: 0 };
      t.debit += l.debit;
      t.credit += l.credit;
      totals.set(l.accountCode, t);
    }
  }
  return accounts.map((account) => {
    const t = totals.get(account.code) ?? { debit: 0, credit: 0 };
    const debit = round2(t.debit);
    const credit = round2(t.credit);
    return { account, debit, credit, balance: round2(isDebitNormal(account.type) ? debit - credit : credit - debit) };
  });
}

export function balanceOf(entries: readonly JournalEntry[], accountCode: string, range?: Partial<DateRange>, debitNormal = true): number {
  let bal = 0;
  for (const e of entries) {
    if (range?.from && e.date < range.from) continue;
    if (range?.to && e.date > range.to) continue;
    for (const l of e.lines) if (l.accountCode === accountCode) bal += debitNormal ? l.debit - l.credit : l.credit - l.debit;
  }
  return round2(bal);
}

export interface ProfitAndLoss {
  revenueLines: Array<{ code: string; name: string; amount: number }>;
  grossRevenue: number;
  discountsReturns: number;
  netRevenue: number;
  cogs: number;
  shrinkage: number;
  grossProfit: number;
  otherIncome: number;
  expenseLines: Array<{ code: string; name: string; amount: number }>;
  totalExpenses: number;
  netProfit: number;
  grossMarginPct: number;
  netMarginPct: number;
}

/** Profit & loss for a period, derived only from journal lines. */
export function profitAndLoss(entries: readonly JournalEntry[], accounts: readonly LedgerAccount[], range: DateRange): ProfitAndLoss {
  const balances = accountBalances(entries, accounts, range);
  const get = (code: string) => balances.find((b) => b.account.code === code)?.balance ?? 0;
  const revenueLines = balances
    .filter((b) => b.account.type === "INCOME" && !["4190", "4300", "4400"].includes(b.account.code) && b.balance !== 0)
    .map((b) => ({ code: b.account.code, name: b.account.name, amount: b.balance }));
  const grossRevenue = round2(revenueLines.reduce((a, l) => a + l.amount, 0));
  const discountsReturns = round2(-get("4190"));
  const netRevenue = round2(grossRevenue - discountsReturns);
  const cogs = get("5100");
  const shrinkage = round2(get("5200") + get("5300"));
  const grossProfit = round2(netRevenue - cogs - shrinkage);
  const otherIncome = round2(get("4300") + get("4400"));
  const expenseLines = balances
    .filter((b) => b.account.type === "EXPENSE" && b.account.code.startsWith("6") && b.balance !== 0)
    .map((b) => ({ code: b.account.code, name: b.account.name, amount: b.balance }));
  const totalExpenses = round2(expenseLines.reduce((a, l) => a + l.amount, 0));
  const netProfit = round2(grossProfit + otherIncome - totalExpenses);
  return {
    revenueLines,
    grossRevenue,
    discountsReturns,
    netRevenue,
    cogs,
    shrinkage,
    grossProfit,
    otherIncome,
    expenseLines,
    totalExpenses,
    netProfit,
    grossMarginPct: netRevenue ? round2((grossProfit / netRevenue) * 100) : 0,
    netMarginPct: netRevenue ? round2((netProfit / netRevenue) * 100) : 0,
  };
}
