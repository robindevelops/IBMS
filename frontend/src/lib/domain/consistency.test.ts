/**
 * Integrity checks on the generated demo data. These are the same invariants the
 * backend's nightly integrity job will check on real data (architecture doc §10).
 */
import { describe, expect, it } from "vitest";
import { generateSeedState } from "@/lib/mock/generate";
import { addDays, resolvePreset } from "./dates";
import { accountBalances, balanceOf, deriveJournal, isBalanced, profitAndLoss } from "./journal";
import { customerLedger, receivables, supplierLedger, payables } from "./ledger";
import { deriveMovements, stockByProduct, theoreticalSheetWeightKg, movingAverageCost } from "./stock";
import { jobCharge, utilizationPct } from "./machines";
import { round2 } from "./money";
import { invoiceTotals } from "./invoice";

const state = generateSeedState();
const journal = deriveJournal(state);

describe("demo data generator", () => {
  it("is deterministic", () => {
    const again = generateSeedState();
    expect(again.salesInvoices.length).toBe(state.salesInvoices.length);
    expect(again.payments.map((p) => p.amount)).toEqual(state.payments.map((p) => p.amount));
  });

  it("produces unique, sequential invoice numbers", () => {
    const numbers = state.salesInvoices.map((i) => i.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    const sorted = [...state.salesInvoices].sort((a, b) => a.number.localeCompare(b.number));
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].date >= sorted[i - 1].date).toBe(true);
  });
});

describe("stock ledger", () => {
  const movements = deriveMovements(state);

  it("never lets stock go negative on any day", () => {
    const running = new Map<string, number>();
    for (const m of movements) {
      const next = round2((running.get(m.productId) ?? 0) + m.qty);
      running.set(m.productId, next);
      expect(next, `${m.productId} on ${m.date}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("links every movement to a source document", () => {
    for (const m of movements) {
      expect(m.sourceType).toBeTruthy();
      expect(m.sourceId).toBeTruthy();
    }
  });

  it("reverses the stock of cancelled invoices", () => {
    const cancelled = state.salesInvoices.find((i) => i.status === "CANCELLED");
    expect(cancelled).toBeDefined();
    const net = movements.filter((m) => m.sourceId === cancelled!.id).reduce((a, m) => a + m.qty, 0);
    expect(net).toBe(0);
  });

  it("stock as of a date ignores later movements", () => {
    const opening = stockByProduct(movements, "2026-06-01");
    const first = state.openingStock.filter((o) => o.productId === "prd-1").reduce((a, o) => a + o.qty, 0);
    expect(opening.get("prd-1")?.qty).toBe(first);
  });
});

describe("general ledger", () => {
  it("every journal entry balances", () => {
    for (const e of journal) expect(isBalanced(e), e.memo).toBe(true);
  });

  it("the trial balance balances", () => {
    const tb = accountBalances(journal, state.ledgerAccounts);
    const debit = round2(tb.reduce((a, b) => a + b.debit, 0));
    const credit = round2(tb.reduce((a, b) => a + b.credit, 0));
    expect(debit).toBe(credit);
  });

  it("receivables control account equals the sum of customer khatas", () => {
    const control = balanceOf(journal, "1300");
    expect(round2(receivables(state).total)).toBe(control);
  });

  it("payables control account equals the sum of supplier ledgers", () => {
    const control = balanceOf(journal, "2100", undefined, false);
    expect(round2(payables(state).total)).toBe(control);
  });

  it("walk-in customer khata nets to zero", () => {
    const entries = customerLedger(state, "cus-walkin");
    expect(entries[entries.length - 1].balance).toBe(0);
  });

  it("supplier ledger balance is positive when we owe money", () => {
    const entries = supplierLedger(state, "sup-1");
    expect(entries[0].kind).toBe("OPENING");
    expect(entries[0].balance).toBe(620000);
  });

  it("net profit equals gross profit + other income − expenses, and is not revenue", () => {
    const range = resolvePreset("all");
    const pl = profitAndLoss(journal, state.ledgerAccounts, range);
    expect(pl.netProfit).toBe(round2(pl.grossProfit + pl.otherIncome - pl.totalExpenses));
    expect(pl.netProfit).toBeLessThan(pl.netRevenue);
    expect(pl.cogs).toBeGreaterThan(0);
  });
});

describe("helpers", () => {
  it("computes theoretical steel sheet weight", () => {
    // 4×8 ft, 3 mm: 1.2192 m × 2.4384 m × 0.003 m × 7850 kg/m³ ≈ 70.01 kg
    expect(theoreticalSheetWeightKg(8, 4, 3)).toBe(70.01);
  });

  it("moving average cost blends old and new stock", () => {
    expect(movingAverageCost(10, 5000, 10, 6000)).toBe(5500);
    expect(movingAverageCost(0, 0, 5, 4200)).toBe(4200);
  });

  it("prices machine jobs by model", () => {
    expect(jobCharge({ pricingModel: "PER_HOUR", rate: 3500, hours: 4, quantity: 0 })).toBe(14000);
    expect(jobCharge({ pricingModel: "PER_PIECE", rate: 120, hours: 2, quantity: 150 })).toBe(18000);
    expect(jobCharge({ pricingModel: "FIXED", rate: 25000, hours: 9, quantity: 3 })).toBe(25000);
    expect(utilizationPct(45, 10, 10)).toBe(45);
  });

  it("date presets resolve relative to the business date", () => {
    expect(resolvePreset("this_week", "2026-12-07")).toEqual({ from: "2026-12-07", to: "2026-12-07" });
    expect(resolvePreset("last_month", "2026-12-07")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolvePreset("fiscal_year", "2026-12-07").from).toBe("2026-07-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("payment allocation", () => {
  it("settles the bill a payment was taken with before applying FIFO", () => {
    const s = generateSeedState();
    const r = receivables(s);
    const paidAtSale = new Map<string, number>();
    for (const p of s.payments) if (p.partyType === "CUSTOMER" && p.direction === "RECEIPT" && p.documentId) paidAtSale.set(p.documentId, (paidAtSale.get(p.documentId) ?? 0) + p.amount);
    let checked = 0;
    for (const inv of s.salesInvoices) {
      if (inv.status !== "POSTED") continue;
      const total = invoiceTotals(inv).grandTotal;
      const paid = paidAtSale.get(inv.id) ?? 0;
      if (paid >= total - 0.001) {
        expect(r.invoiceOutstanding.get(inv.id) ?? 0, inv.number).toBe(0);
        checked++;
      } else {
        // Never more outstanding than what was left unpaid at the counter
        expect(r.invoiceOutstanding.get(inv.id) ?? 0, inv.number).toBeLessThanOrEqual(round2(total - paid) + 0.001);
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
