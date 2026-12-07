/**
 * Tests for the accounting views added in Phase 1: account ledgers, the balance
 * sheet equation, cash never going negative, and machine working days.
 */
import { describe, expect, it } from "vitest";
import { accountLedger } from "@/features/accounts/journal-utils";
import { generateSeedState } from "@/lib/mock/generate";
import { addDays } from "./dates";
import { accountBalances, balanceOf, deriveJournal } from "./journal";
import { workingDays } from "./machines";
import { round2 } from "./money";

const state = generateSeedState();
const journal = deriveJournal(state);

describe("account ledger", () => {
  it("running balance ends at the account balance", () => {
    for (const a of state.moneyAccounts) {
      const l = accountLedger(journal, a.code, true);
      expect(l.closing).toBe(balanceOf(journal, a.code));
    }
  });

  it("opening balance + period movement = closing balance", () => {
    const range = { from: "2026-11-01", to: "2026-11-30" };
    const l = accountLedger(journal, "1100", true, range);
    expect(l.opening).toBe(balanceOf(journal, "1100", { to: "2026-10-31" }));
    expect(round2(l.opening + l.totalDebit - l.totalCredit)).toBe(l.closing);
    expect(l.closing).toBe(balanceOf(journal, "1100", { to: range.to }));
  });

  it("uses credit-normal balances for liabilities", () => {
    const l = accountLedger(journal, "2100", false);
    expect(l.closing).toBe(balanceOf(journal, "2100", undefined, false));
    expect(l.closing).toBeGreaterThan(0);
  });
});

describe("balance sheet", () => {
  it("assets = liabilities + equity (including profit to date) on any date", () => {
    for (const to of ["2026-07-31", "2026-09-30", "2026-12-07"]) {
      const b = accountBalances(journal, state.ledgerAccounts, { to });
      const total = (t: string) => round2(b.filter((x) => x.account.type === t).reduce((s, x) => s + x.balance, 0));
      const retained = round2(total("INCOME") - total("EXPENSE"));
      expect(round2(total("ASSET") - total("LIABILITY") - total("EQUITY") - retained)).toBe(0);
    }
  });
});

describe("cash and bank", () => {
  it("no cash or bank account goes below zero on any day of the demo data", () => {
    const start = "2026-06-01";
    for (const a of state.moneyAccounts) {
      let min = Infinity;
      for (let d = start; d <= "2026-12-07"; d = addDays(d, 1)) min = Math.min(min, balanceOf(journal, a.code, { to: d }));
      expect(min, a.name).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("machine working days", () => {
  it("excludes the weekly closing day", () => {
    // 2026-12-01 (Tue) … 2026-12-07 (Mon): one Sunday (6 Dec)
    expect(workingDays("2026-12-01", "2026-12-07", 0)).toBe(6);
    expect(workingDays("2026-12-06", "2026-12-06", 0)).toBe(0);
    expect(workingDays("2026-12-07", "2026-12-01", 0)).toBe(0);
  });
});
