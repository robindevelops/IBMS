import type { DataState } from "@/lib/data/state";
import type { ISODate, JournalEntry } from "@/types/domain";
import { addMonths, endOfMonth, isWithin, monthKey, monthLabel, type DateRange } from "./dates";
import { invoiceTotals } from "./invoice";
import { profitAndLoss } from "./journal";
import { customerLedger, returnValue, type ReceivablesSnapshot } from "./ledger";
import { round2, sum } from "./money";

/**
 * Financial record-book figures. Four amounts that are easy to confuse are kept apart:
 *
 *  - BILLED    the full amount of the bills recorded (tax and charges included),
 *              by bill date. Cancelled bills are excluded.
 *  - REVENUE   the income the accounts recognise: bill value without sales tax,
 *              minus returns and discounts (from the journal, by date).
 *  - RECEIVED  money that actually came in from customers, by payment date, less
 *              any refunds paid back.
 *  - PENDING   what customers still owe (khata balances, FIFO-allocated to bills).
 *
 * A bill can be billed in one month and paid in another, so billed and received
 * for the same period are not expected to match.
 */

/** How one customer's khata balance is made up. opening + billed − returns − received + refunds = balance. */
export interface CustomerAccountSummary {
  opening: number;
  billed: number;
  billCount: number;
  returns: number;
  received: number;
  refunds: number;
  balance: number;
  lastBillDate: ISODate | null;
  lastPaymentDate: ISODate | null;
}

export function customerAccountSummary(state: DataState, customerId: string): CustomerAccountSummary {
  const entries = customerLedger(state, customerId);
  let opening = 0;
  let billed = 0;
  let billCount = 0;
  let returns = 0;
  let received = 0;
  let refunds = 0;
  let lastBillDate: ISODate | null = null;
  let lastPaymentDate: ISODate | null = null;
  for (const e of entries) {
    switch (e.kind) {
      case "OPENING":
        opening += e.debit - e.credit;
        break;
      case "INVOICE":
        billed += e.debit;
        billCount += 1;
        if (!lastBillDate || e.date > lastBillDate) lastBillDate = e.date;
        break;
      case "CANCELLATION":
        // A cancelled bill is not business: remove it from billed rather than counting it as a payment.
        billed -= e.credit;
        billCount -= 1;
        break;
      case "RETURN":
        returns += e.credit;
        break;
      case "PAYMENT":
        received += e.credit;
        if (!lastPaymentDate || e.date > lastPaymentDate) lastPaymentDate = e.date;
        break;
      case "REFUND":
        refunds += e.debit;
        break;
    }
  }
  const balance = entries.length ? entries[entries.length - 1].balance : 0;
  return {
    opening: round2(opening),
    billed: round2(billed),
    billCount,
    returns: round2(returns),
    received: round2(received),
    refunds: round2(refunds),
    balance,
    lastBillDate,
    lastPaymentDate,
  };
}

export interface PeriodFinance {
  billed: number;
  billCount: number;
  revenue: number;
  received: number;
  refunds: number;
  /** received − refunds */
  netReceived: number;
}

export function periodFinance(
  state: DataState,
  journal: readonly JournalEntry[],
  range: DateRange,
): PeriodFinance {
  const bills = state.salesInvoices.filter((i) => i.status === "POSTED" && isWithin(i.date, range));
  const customerPayments = state.payments.filter((p) => p.partyType === "CUSTOMER" && isWithin(p.date, range));
  const received = sum(customerPayments.filter((p) => p.direction === "RECEIPT"), (p) => p.amount);
  const refunds = sum(customerPayments.filter((p) => p.direction === "DISBURSEMENT"), (p) => p.amount);
  return {
    billed: sum(bills, (b) => invoiceTotals(b).grandTotal),
    billCount: bills.length,
    revenue: profitAndLoss(journal, state.ledgerAccounts, range).netRevenue,
    received,
    refunds,
    netReceived: round2(received - refunds),
  };
}

/** Billed, revenue and money received for each of the last `months` calendar months up to `to`. */
export function monthlyFinance(state: DataState, journal: readonly JournalEntry[], to: ISODate, months = 12) {
  const out: Array<{ key: string; month: string; billed: number; revenue: number; received: number }> = [];
  const thisMonth = `${to.slice(0, 7)}-01`;
  for (let i = months - 1; i >= 0; i--) {
    const first = addMonths(thisMonth, -i);
    const range = { from: first, to: i === 0 ? to : endOfMonth(first) };
    const f = periodFinance(state, journal, range);
    out.push({ key: monthKey(first), month: monthLabel(monthKey(first)), billed: f.billed, revenue: f.revenue, received: f.netReceived });
  }
  return out;
}

/** Totals across every customer khata. Advances (negative balances) are reported separately, not netted. */
export function receivablesTotals(receivablesSnapshot: ReceivablesSnapshot) {
  let owed = 0;
  let owingCustomers = 0;
  let advances = 0;
  let over90 = 0;
  for (const p of receivablesSnapshot.byCustomer.values()) {
    if (p.balance > 0.5) {
      owed += p.balance;
      owingCustomers += 1;
    } else if (p.balance < -0.5) {
      advances += -p.balance;
    }
    over90 += p.aging.over90;
  }
  let pendingOnBills = 0;
  let pendingBills = 0;
  for (const v of receivablesSnapshot.invoiceOutstanding.values()) {
    if (v > 0.5) {
      pendingOnBills += v;
      pendingBills += 1;
    }
  }
  return {
    owed: round2(owed),
    owingCustomers,
    advances: round2(advances),
    over90: round2(over90),
    pendingOnBills: round2(pendingOnBills),
    pendingBills,
  };
}

export type BillPaymentState = "PAID" | "PARTIAL" | "PENDING" | "CANCELLED";

export const BILL_STATE_LABELS: Record<BillPaymentState, string> = {
  PAID: "Paid",
  PARTIAL: "Partially paid",
  PENDING: "Pending",
  CANCELLED: "Cancelled",
};

/**
 * Splits a bill into paid, returned and pending. `settled` is the bill total minus its
 * FIFO outstanding; a return credit is applied to its own bill first (see ledger.ts),
 * so the rest of what was settled came from payments.
 */
export function billBreakdown(
  state: DataState,
  invoiceId: string,
  total: number,
  outstanding: number,
  cancelled: boolean,
) {
  if (cancelled) return { paid: 0, returned: 0, pending: 0, state: "CANCELLED" as BillPaymentState };
  const returnedValue = sum(state.salesReturns.filter((r) => r.invoiceId === invoiceId), returnValue);
  const settled = round2(total - outstanding);
  const returned = round2(Math.min(returnedValue, settled));
  const paid = round2(settled - returned);
  const state_: BillPaymentState = outstanding <= 0.5 ? "PAID" : paid > 0.5 ? "PARTIAL" : "PENDING";
  return { paid, returned, pending: round2(Math.max(outstanding, 0)), state: state_ };
}
