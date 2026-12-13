import { describe, expect, it } from "vitest";
import { generateSeedState } from "@/lib/mock/generate";
import { DEMO_TODAY, resolvePreset } from "./dates";
import { billBreakdown, customerAccountSummary, monthlyFinance, periodFinance, receivablesTotals } from "./finance";
import { invoiceTotals } from "./invoice";
import { deriveJournal } from "./journal";
import { receivables } from "./ledger";
import { round2, sum } from "./money";

const state = generateSeedState();
const journal = deriveJournal(state);
const snapshot = receivables(state);

describe("customer account summary", () => {
  it("explains every khata balance: opening + billed − returns − received + refunds", () => {
    for (const c of state.customers) {
      const s = customerAccountSummary(state, c.id);
      expect(round2(s.opening + s.billed - s.returns - s.received + s.refunds)).toBeCloseTo(s.balance, 2);
      expect(s.balance).toBeCloseTo(snapshot.byCustomer.get(c.id)?.balance ?? 0, 2);
    }
  });

  it("counts only posted bills as billed", () => {
    for (const c of state.customers.slice(0, 10)) {
      const posted = state.salesInvoices.filter((i) => i.customerId === c.id && i.status === "POSTED");
      const s = customerAccountSummary(state, c.id);
      expect(s.billCount).toBe(posted.length);
      expect(s.billed).toBeCloseTo(sum(posted, (i) => invoiceTotals(i).grandTotal), 2);
    }
  });
});

describe("period finance", () => {
  it("keeps billed, revenue and received separate", () => {
    const f = periodFinance(state, journal, resolvePreset("this_year"));
    expect(f.billed).toBeGreaterThan(0);
    expect(f.received).toBeGreaterThan(0);
    expect(f.netReceived).toBeCloseTo(f.received - f.refunds, 2);
    // Revenue excludes sales tax and returns, so it cannot exceed the billed amount plus other income lines.
    expect(f.revenue).not.toBe(f.billed);
  });

  it("monthly figures add up to the year", () => {
    const months = monthlyFinance(state, journal, DEMO_TODAY, Number(DEMO_TODAY.slice(5, 7)));
    const year = periodFinance(state, journal, resolvePreset("this_year"));
    expect(round2(sum(months, (m) => m.billed))).toBeCloseTo(year.billed, 2);
    expect(round2(sum(months, (m) => m.received))).toBeCloseTo(year.netReceived, 2);
    expect(round2(sum(months, (m) => m.revenue))).toBeCloseTo(year.revenue, 2);
  });
});

describe("receivables totals and bill breakdown", () => {
  it("separates amounts owed from advances", () => {
    const t = receivablesTotals(snapshot);
    expect(round2(t.owed - t.advances)).toBeCloseTo(snapshot.total, 0);
  });

  it("each bill splits exactly into paid + returned + pending", () => {
    for (const inv of state.salesInvoices) {
      const total = invoiceTotals(inv).grandTotal;
      const outstanding = snapshot.invoiceOutstanding.get(inv.id) ?? 0;
      const b = billBreakdown(state, inv.id, total, outstanding, inv.status === "CANCELLED");
      if (inv.status === "CANCELLED") continue;
      expect(round2(b.paid + b.returned + b.pending)).toBeCloseTo(total, 2);
      expect(b.paid).toBeGreaterThanOrEqual(0);
    }
  });
});
