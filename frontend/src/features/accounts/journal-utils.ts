import type { DataState } from "@/lib/data/state";
import { round2 } from "@/lib/domain/money";
import type { DateRange } from "@/lib/domain/dates";
import type { JournalEntry, LedgerAccount } from "@/types/domain";

export const SOURCE_LABELS: Record<string, string> = {
  OPENING: "Opening balance",
  SALES_INVOICE: "Sales invoice",
  SALES_RETURN: "Sales return",
  PURCHASE: "Purchase bill",
  PURCHASE_RETURN: "Purchase return",
  PAYMENT: "Payment / receipt",
  TRANSFER: "Account transfer",
  EXPENSE: "Expense",
  STOCK_ADJUSTMENT: "Stock adjustment",
};

export const ACCOUNT_TYPE_LABELS: Record<LedgerAccount["type"], string> = {
  ASSET: "Assets",
  LIABILITY: "Liabilities",
  EQUITY: "Equity",
  INCOME: "Income",
  EXPENSE: "Expenses",
};

export function isDebitNormal(type: LedgerAccount["type"]): boolean {
  return type === "ASSET" || type === "EXPENSE";
}

/** Where the document behind a journal entry can be opened, if it has a page. */
export function sourceHref(e: JournalEntry, state: DataState): string | null {
  switch (e.sourceType) {
    case "SALES_INVOICE":
      return `/sales/invoices/${e.sourceId}`;
    case "PURCHASE":
      return `/purchases/${e.sourceId}`;
    case "EXPENSE":
      return `/expenses/all/${e.sourceId}`;
    case "SALES_RETURN":
      return "/sales/returns";
    case "PURCHASE_RETURN":
      return "/purchases/returns";
    case "STOCK_ADJUSTMENT":
      return "/inventory/adjustments";
    case "TRANSFER": {
      const t = state.transfers.find((x) => x.id === e.sourceId);
      const from = state.moneyAccounts.find((a) => a.id === t?.fromAccountId);
      return from?.kind === "BANK" ? "/accounts/bank" : "/accounts/cash";
    }
    case "PAYMENT": {
      const p = state.payments.find((x) => x.id === e.sourceId);
      if (!p) return null;
      return p.partyType === "CUSTOMER" ? `/customers/${p.partyId}` : `/suppliers/${p.partyId}`;
    }
    case "OPENING":
      if (e.id.startsWith("je-open-c-")) return `/customers/${e.sourceId}`;
      if (e.id.startsWith("je-open-s-")) return `/suppliers/${e.sourceId}`;
      return null;
    default:
      return null;
  }
}

export interface AccountLedgerRow {
  entry: JournalEntry;
  debit: number;
  credit: number;
  balance: number;
}

/**
 * One account's movements with a running balance. Entries before `range.from`
 * are rolled into the opening balance. Balance is in the account's normal
 * direction (assets/expenses: debit − credit; others: credit − debit).
 */
export function accountLedger(entries: readonly JournalEntry[], code: string, debitNormal: boolean, range?: Partial<DateRange>) {
  let opening = 0;
  let running = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  const rows: AccountLedgerRow[] = [];
  for (const e of entries) {
    if (range?.to && e.date > range.to) continue;
    let debit = 0;
    let credit = 0;
    for (const l of e.lines) {
      if (l.accountCode !== code) continue;
      debit += l.debit;
      credit += l.credit;
    }
    if (debit === 0 && credit === 0) continue;
    const delta = debitNormal ? debit - credit : credit - debit;
    if (range?.from && e.date < range.from) {
      opening += delta;
      continue;
    }
    if (rows.length === 0) running = opening;
    running += delta;
    totalDebit += debit;
    totalCredit += credit;
    rows.push({ entry: e, debit: round2(debit), credit: round2(credit), balance: round2(running) });
  }
  const closing = rows.length ? rows[rows.length - 1].balance : round2(opening);
  return { opening: round2(opening), rows, closing, totalDebit: round2(totalDebit), totalCredit: round2(totalCredit) };
}

export function entryTotal(e: JournalEntry): number {
  return round2(e.lines.reduce((s, l) => s + l.debit, 0));
}
