/**
 * Financial Report figures against a real PostgreSQL database. The test records one
 * known month (March 2019, a year no other test uses) and checks every figure against
 * amounts worked out by hand, so revenue, collections, receivables, expenses, cash flow
 * and staff advances are each counted once and kept apart.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Agent } from "supertest";
import type pg from "pg";
import { CASH_ACCOUNT, closeApp, getApp, key, loginAs, pool } from "./helpers.js";
import { bucketsBetween, previousRange } from "../src/modules/reports/financial-dates.js";

let db: pg.Pool;
let owner: Agent;
let sales: Agent;
let accountant: Agent;
let trailerId: string;
let retailId: string;

const MARCH = "from=2019-03-01&to=2019-03-31";
const cash = (amount: number) => ({ method: "CASH", accountId: CASH_ACCOUNT, amount });

async function ok(res: { status: number; body: unknown }, status = 201) {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  return res.body as Record<string, any>;
}

beforeAll(async () => {
  db = pool();
  await getApp();
  owner = await loginAs(db, "OWNER");
  sales = await loginAs(db, "SALES");
  accountant = await loginAs(db, "ACCOUNTANT");

  const a = await ok(await owner.post("/api/customers").send({ name: "FR Trailer Works", partyType: "TRAILER_MAKER" }));
  const b = await ok(await owner.post("/api/customers").send({ name: "FR Retail Buyer" }));
  trailerId = a.customer.id;
  retailId = b.customer.id;
  // Brought forward from the paper khata: a balance, not revenue.
  await ok(await owner.post(`/api/customers/${trailerId}/opening-balance`).send({ amount: 5000, asOf: "2019-01-01" }), 201);

  const bill = (body: Record<string, unknown>) => owner.post("/api/bills").set("Idempotency-Key", key()).send(body);
  // 100,000 of items − 1,000 discount + 2,000 delivery = 101,000; 40,000 paid with it.
  await ok(await bill({ customerId: trailerId, date: "2019-03-05", lines: [{ description: "Trailer chassis channel", amount: 100000 }], discount: 1000, charges: 2000, paidNow: [cash(40000)] }));
  await ok(await bill({ customerId: retailId, date: "2019-03-10", lines: [{ description: "MS sheet 16g", amount: 50000 }] }));
  await ok(await bill({ date: "2019-03-12", walkInName: "Counter", lines: [{ description: "Nails", amount: 10000 }], paidNow: [cash(10000)] }));
  // A bill entered by mistake and cancelled: it must not count anywhere.
  const wrong = await ok(await bill({ customerId: retailId, date: "2019-03-22", lines: [{ description: "Mistake", amount: 7000 }] }));
  await ok(await owner.post(`/api/bills/${wrong.bill.id}/cancel`).send({ reason: "Entered twice" }));

  await ok(await owner.post("/api/payments").set("Idempotency-Key", key()).send({ customerId: retailId, date: "2019-03-20", lines: [cash(20000)] }));
  await ok(await owner.post("/api/payments").set("Idempotency-Key", key()).send({ customerId: trailerId, date: "2019-04-02", lines: [cash(30000)] }));

  const heads = await owner.get("/api/daybook/expense-accounts");
  const rent = heads.body.accounts.find((x: { name: string }) => x.name === "Shop Rent").id;
  const bank = await ok(await owner.post("/api/accounts/money").send({ kind: "BANK", name: "FR Test Bank" }));
  const out = (body: Record<string, unknown>) => owner.post("/api/daybook/cash-outs").set("Idempotency-Key", key()).send({ fromAccountId: CASH_ACCOUNT, ...body });
  await ok(await out({ date: "2019-03-15", kind: "EXPENSE", toAccountId: rent, amount: 8000 }));
  await ok(await out({ date: "2019-03-16", kind: "OWNER_DRAWING", amount: 3000 }));
  await ok(await out({ date: "2019-03-17", kind: "TRANSFER", toAccountId: bank.account.id, amount: 5000 }));

  const emp = await ok(await owner.post("/api/employees").send({ fullName: "FR Helper", designation: "Helper", joiningDate: "2018-01-01" }));
  const give = (date: string, type: string, amount: number) =>
    owner.post("/api/employee-transactions").set("Idempotency-Key", key()).send({ employeeId: emp.employee.id, date, type, amount, method: "CASH", accountId: CASH_ACCOUNT, description: type });
  await ok(await give("2019-03-18", "SALARY_ADVANCE", 6000));
  await ok(await give("2019-03-25", "EIDI", 2000));
  await ok(await give("2019-03-28", "REPAYMENT", 1000));
});

afterAll(async () => {
  await closeApp();
  await db.end();
});

describe("comparison periods", () => {
  it("compares a whole month with the whole month before, and month-to-date with the same days", () => {
    expect(previousRange("2019-03-01", "2019-03-31")).toEqual({ from: "2019-02-01", to: "2019-02-28" });
    expect(previousRange("2026-12-01", "2026-12-14")).toEqual({ from: "2026-11-01", to: "2026-11-14" });
    expect(previousRange("2026-01-01", "2026-03-31")).toEqual({ from: "2025-10-01", to: "2025-12-31" });
    expect(previousRange("2026-01-01", "2026-12-14")).toEqual({ from: "2025-01-01", to: "2025-12-14" });
    expect(previousRange("2026-12-08", "2026-12-14")).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(previousRange("2024-03-31", "2024-03-31")).toEqual({ from: "2024-03-30", to: "2024-03-30" });
  });

  it("splits a range into calendar buckets clipped to the range", () => {
    expect(bucketsBetween("2026-11-20", "2027-01-05", "month").map((b) => [b.key, b.from, b.to])).toEqual([
      ["2026-11", "2026-11-20", "2026-11-30"],
      ["2026-12", "2026-12-01", "2026-12-31"],
      ["2027-01", "2027-01-01", "2027-01-05"],
    ]);
    expect(bucketsBetween("2026-12-10", "2026-12-16", "week").map((b) => b.key)).toEqual(["2026-12-07", "2026-12-14"]);
  });
});

describe("financial report", () => {
  it("keeps revenue, collections, expenses and non-expenses apart for the month", async () => {
    const o = await ok(await owner.get(`/api/reports/financial/overview?${MARCH}`), 200);
    expect(o.current).toMatchObject({
      revenue: "161000.00", // 160,000 items + 2,000 charges − 1,000 discount; cancelled bill excluded
      sales: "160000.00",
      otherIncome: "2000.00",
      discounts: "1000.00",
      billed: "161000.00",
      billCount: 3,
      collected: "70000.00", // 40,000 with the bill + 10,000 walk-in + 20,000 payment
      expenses: "10000.00", // rent 8,000 + Eidi 2,000
      operatingExpenses: "8000.00",
      staffBenefits: "2000.00",
      ownerDrawings: "3000.00", // not an expense
      advancesGiven: "6000.00", // not an expense
      advancesRepaid: "1000.00",
      surplusBeforeCost: "151000.00",
    });
    expect(o.end).toMatchObject({ cash: "47000.00", bank: "5000.00", money: "52000.00", receivable: "96000.00", employeeAdvances: "5000.00" });
    expect(o.start.receivable).toBe("5000.00"); // the opening balance only
    expect(o.previous).toEqual({ from: "2019-02-01", to: "2019-02-28" });
    expect(o.kpis.revenue.change).toBeNull(); // nothing to compare with
    expect(o.unavailable.grossProfit).toMatch(/not recorded/);
    expect(o.dataGaps.map((g: { id: string }) => g.id)).toContain("cost-of-goods");
    expect(o.insights.some((i: { id: string }) => i.id === "collections-behind")).toBe(true);
  });

  it("cash flow ties opening + in − out to the closing balance, without counting the move to the bank", async () => {
    const all = await ok(await owner.get(`/api/reports/financial/cashflow?${MARCH}&granularity=week`), 200);
    expect(all).toMatchObject({ opening: "0.00", inflow: "71000.00", outflow: "19000.00", net: "52000.00", closing: "52000.00", checkDifference: "0.00", movedBetweenOwnAccounts: "5000.00" });
    const cat = (id: string) => all.categories.find((c: { id: string }) => c.id === id).amount;
    expect([cat("collections"), cat("repayments"), cat("expenses"), cat("staffBenefits"), cat("advances"), cat("drawings")]).toEqual(["70000.00", "1000.00", "8000.00", "2000.00", "6000.00", "3000.00"]);
    expect(all.series.at(-1).closing).toBe("52000.00");

    const cashOnly = await ok(await owner.get(`/api/reports/financial/cashflow?${MARCH}&scope=cash`), 200);
    expect(cashOnly).toMatchObject({ inflow: "71000.00", outflow: "24000.00", closing: "47000.00", checkDifference: "0.00" });
    expect(cashOnly.series).toHaveLength(31);
  });

  it("monthly rows carry growth and month-end balances", async () => {
    const m = await ok(await owner.get("/api/reports/financial/monthly?from=2019-03-01&to=2019-04-30"), 200);
    expect(m.months.map((x: { month: string }) => x.month)).toEqual(["2019-03", "2019-04"]);
    expect(m.months[1]).toMatchObject({ revenue: "0.00", collected: "30000.00", receivableAtEnd: "66000.00", revenueGrowth: -100 });
    expect(m.months[0].expensesByHead.map((e: { name: string; amount: string }) => [e.name, e.amount])).toEqual([["Shop Rent", "8000.00"], ["Staff Eidi", "2000.00"]]);
    expect(m.best.month).toBe("2019-03");
    expect(m.worst.month).toBe("2019-04");
    // Months before the first record are never ranked as the "lowest".
    const longer = await ok(await owner.get("/api/reports/financial/monthly?from=2018-10-01&to=2019-04-30"), 200);
    expect(longer.worst.month).not.toMatch(/^2018/);
    expect(m.totals.collected).toBe("100000.00");
  });

  it("revenue by item adds up to the Sales account, and by customer type separates walk-ins", async () => {
    const r = await ok(await owner.get(`/api/reports/financial/revenue?${MARCH}`), 200);
    expect(r.reconciliation).toEqual({ itemLines: "160000.00", salesAccount: "160000.00", difference: "0.00" });
    const types = Object.fromEntries(r.byCustomerType.map((t: { type: string; amount: string }) => [t.type, t.amount]));
    expect(types).toMatchObject({ TRAILER_MAKER: "101000.00", RETAIL: "50000.00", WALK_IN: "10000.00" });
    expect(r.largeBills.count).toBe(1);
    expect(r.largeBills.bills[0].total).toBe("101000.00");
    expect(r.byCustomer[0]).toMatchObject({ name: "FR Trailer Works", billed: "101000.00" });
  });

  it("customer figures: billed, collected, balances at both ends and partial payers", async () => {
    const c = await ok(await owner.get(`/api/reports/financial/customers?${MARCH}`), 200);
    const t = c.customers.find((x: { id: string }) => x.id === trailerId);
    expect(t).toMatchObject({ billed: "101000.00", collected: "40000.00", balanceStart: "5000.00", balanceEnd: "66000.00", partialBills: 1 });
    expect(c.partialPayers.map((x: { id: string }) => x.id)).toEqual(expect.arrayContaining([trailerId, retailId]));
    const detail = await ok(await owner.get(`/api/reports/financial/customers/${trailerId}?from=2019-01-01&to=2019-04-30`), 200);
    // Short ranges show the twelve months up to the end of the range.
    expect(detail.trend.slice(-4).map((x: { balance: string }) => x.balance)).toEqual(["5000.00", "5000.00", "66000.00", "36000.00"]);
  });

  it("expenses list every head, and keep drawings and advances out", async () => {
    const e = await ok(await owner.get(`/api/reports/financial/expenses?${MARCH}`), 200);
    expect(e.totals).toMatchObject({ expenses: "10000.00", operating: "8000.00", staffBenefits: "2000.00" });
    expect(e.notExpenses).toEqual({ ownerDrawings: "3000.00", employeeAdvancesGiven: "6000.00", employeeAdvancesRepaid: "1000.00" });
    expect(e.heads.find((h: { name: string }) => h.name === "Electricity Bill").amount).toBe("0.00");
  });

  it("staff: advances outstanding are a balance owed to the shop, Eidi is a benefit", async () => {
    const s = await ok(await owner.get(`/api/reports/financial/employees?${MARCH}`), 200);
    expect(s.totals).toMatchObject({ advancesGiven: "6000.00", advancesRepaid: "1000.00", benefits: "2000.00", outstandingStart: "0.00", outstandingEnd: "5000.00", salaries: null });
    const helper = s.employees.find((x: { name: string }) => x.name === "FR Helper");
    expect(helper).toMatchObject({ advancesGiven: "6000.00", repaid: "1000.00", eidi: "2000.00", outstanding: "5000.00" });
  });

  it("yearly totals agree with the monthly ones", async () => {
    const y = await ok(await owner.get("/api/reports/financial/yearly"), 200);
    const y2019 = y.years.find((x: { year: number }) => x.year === 2019);
    expect(y2019).toMatchObject({ revenue: "161000.00", collected: "100000.00", expenses: "10000.00" });
    expect(y2019.bestMonth.month).toBe("2019-03");
  });

  it("is limited to roles that may see the accounts", async () => {
    expect((await sales.get(`/api/reports/financial/overview?${MARCH}`)).status).toBe(403);
    expect((await accountant.get(`/api/reports/financial/overview?${MARCH}`)).status).toBe(200);
    expect((await owner.get("/api/reports/financial/overview?from=2019-03-31&to=2019-03-01")).status).toBe(400);
  });
});
