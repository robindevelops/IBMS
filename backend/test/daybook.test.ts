/**
 * Day book against a real PostgreSQL database: money in from payments, money out
 * (expense, owner's cash, move to bank), cancelling, cash counts, and the rules.
 * Uses its own date so other tests' entries don't mix into the day's figures.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Agent } from "supertest";
import type pg from "pg";
import { CASH_ACCOUNT, closeApp, getApp, key, loginAs, pool } from "./helpers.js";

const DAY = "2026-11-05";
let db: pg.Pool;
let owner: Agent;
let sales: Agent;
let accountant: Agent;
let rentId: string;
let bankId: string;

async function day(d = DAY) {
  const res = await owner.get(`/api/daybook?date=${d}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body;
}

function out(body: Record<string, unknown>, k = key(), agent = owner) {
  return agent.post("/api/daybook/cash-outs").set("Idempotency-Key", k).send({ date: DAY, fromAccountId: CASH_ACCOUNT, ...body });
}

beforeAll(async () => {
  db = pool();
  await getApp();
  owner = await loginAs(db, "OWNER");
  sales = await loginAs(db, "SALES");
  accountant = await loginAs(db, "ACCOUNTANT");
  const heads = await owner.get("/api/daybook/expense-accounts");
  rentId = heads.body.accounts.find((a: { name: string }) => a.name === "Shop Rent").id;
  const bank = await owner.post("/api/accounts/money").send({ kind: "BANK", name: "Day Book Test Bank" });
  bankId = bank.body.account.id;
});

afterAll(async () => {
  await closeApp();
  await db.end();
});

describe("day book", () => {
  it("lists the shop's expense heads", async () => {
    const res = await owner.get("/api/daybook/expense-accounts");
    expect(res.body.accounts.map((a: { name: string }) => a.name)).toEqual(
      expect.arrayContaining(["Shop Rent", "Electricity Bill", "Internet & Phone Bill", "Other Expenses"]),
    );
  });

  it("shows a payment received as money in, and keeps a running balance", async () => {
    const before = await day();
    const c = await owner.post("/api/customers").send({ name: "Day Book Customer" });
    const pay = await owner
      .post("/api/payments")
      .set("Idempotency-Key", key())
      .send({ customerId: c.body.customer.id, date: DAY, lines: [{ method: "CASH", accountId: CASH_ACCOUNT, amount: 10000 }], allocations: "none" });
    expect(pay.status, JSON.stringify(pay.body)).toBe(201);
    const after = await day();
    expect(Number(after.moneyIn) - Number(before.moneyIn)).toBe(10000);
    expect(Number(after.expected)).toBe(Number(after.opening) + Number(after.moneyIn) - Number(after.moneyOut));
    const last = after.movements.at(-1);
    expect(last.description).toContain("Day Book Customer");
    expect(last.balance).toBe(after.expected);
  });

  it("records an expense, the owner's cash and a move to the bank, each posted to the ledger", async () => {
    const before = await day();
    expect((await out({ kind: "EXPENSE", toAccountId: rentId, amount: 2500, paidTo: "Landlord" })).status).toBe(201);
    expect((await out({ kind: "OWNER_DRAWING", amount: 1000 })).status).toBe(201);
    const moved = await out({ kind: "TRANSFER", toAccountId: bankId, amount: 3000 });
    expect(moved.status, JSON.stringify(moved.body)).toBe(201);
    expect(moved.body.cashOut.number).toMatch(/^CO-2026-\d{4}$/);

    const after = await day();
    expect(Number(after.moneyOut) - Number(before.moneyOut)).toBe(6500);
    expect(Number(after.expected)).toBe(Number(before.expected) - 6500);
    expect(after.cashOuts.map((o: { kind: string }) => o.kind)).toEqual(expect.arrayContaining(["EXPENSE", "OWNER_DRAWING", "TRANSFER"]));
    const bank = after.accounts.find((a: { id: string }) => a.id === bankId);
    expect(bank.in).toBe("3000.00");

    // The ledger stays balanced and the rent lands on the expense account
    const { rows } = await db.query(
      `select coalesce(sum(jl.debit - jl.credit),0)::numeric(18,2)::text as b from journal_lines jl join accounts a on a.id = jl.account_id where a.code = '5100'`,
    );
    expect(Number(rows[0].b)).toBeGreaterThanOrEqual(2500);
  });

  it("does not record the same money-out twice on a retry", async () => {
    const k = key();
    const a = await out({ kind: "EXPENSE", toAccountId: rentId, amount: 50 }, k);
    const b = await out({ kind: "EXPENSE", toAccountId: rentId, amount: 50 }, k);
    expect(a.status).toBe(201);
    expect(b.body.cashOut.id).toBe(a.body.cashOut.id);
  });

  it("cancels a mistake with a reversing entry and keeps it listed", async () => {
    const before = await day();
    const o = await out({ kind: "EXPENSE", toAccountId: rentId, amount: 700 });
    const c = await owner.post(`/api/daybook/cash-outs/${o.body.cashOut.id}/cancel`).send({ reason: "Typed twice" });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const after = await day();
    expect(after.expected).toBe(before.expected);
    const listed = after.cashOuts.find((x: { id: string }) => x.id === o.body.cashOut.id);
    expect(listed.status).toBe("CANCELLED");
    expect(listed.cancelReason).toBe("Typed twice");
    const again = await owner.post(`/api/daybook/cash-outs/${o.body.cashOut.id}/cancel`).send({ reason: "Again" });
    expect(again.status).toBe(409);
  });

  it("saves a cash count next to the expected cash and shows the difference", async () => {
    const d = await day();
    const res = await owner.post("/api/daybook/counts").send({ date: DAY, counted: Number(d.expected) - 200, notes: "Short by 200" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.count.expected).toBe(d.expected);
    expect(res.body.count.difference).toBe("-200.00");
    const after = await day();
    expect(after.counts[0].difference).toBe("-200.00");
    expect(after.expected).toBe(d.expected); // a count doesn't change the books
  });

  it("refuses bad entries", async () => {
    expect((await out({ kind: "EXPENSE", amount: 100 })).status).toBe(400); // no expense type
    expect((await out({ kind: "EXPENSE", toAccountId: bankId, amount: 100 })).status).toBe(422); // a bank is not an expense
    expect((await out({ kind: "TRANSFER", toAccountId: CASH_ACCOUNT, amount: 100 })).status).toBe(422); // to itself
    expect((await out({ kind: "OWNER_DRAWING", amount: 0 })).status).toBe(400);
    expect((await out({ kind: "OWNER_DRAWING", amount: 100, date: "2099-01-01" })).status).toBe(422);
  });

  it("lets the accountant record but not cancel, and the sales role neither", async () => {
    const o = await out({ kind: "OWNER_DRAWING", amount: 10 }, key(), accountant);
    expect(o.status).toBe(201);
    expect((await accountant.post(`/api/daybook/cash-outs/${o.body.cashOut.id}/cancel`).send({ reason: "Not allowed" })).status).toBe(403);
    expect((await out({ kind: "OWNER_DRAWING", amount: 10 }, key(), sales)).status).toBe(403);
    expect((await sales.get(`/api/daybook?date=${DAY}`)).status).toBe(403);
  });

  it("shows the same cash balance on Cash & Bank Accounts as in the ledger", async () => {
    const res = await owner.get("/api/accounts/money");
    const cashRow = res.body.accounts.find((a: { id: string }) => a.id === CASH_ACCOUNT);
    const { rows } = await db.query("select coalesce(sum(debit - credit),0)::numeric(18,2)::text as b from journal_lines where account_id = $1", [CASH_ACCOUNT]);
    expect(cashRow.balance).toBe(rows[0].b);
    expect(Number(rows[0].b)).not.toBe(0);
  });

  it("never lets the database delete or change a saved entry or count", async () => {
    const o = await out({ kind: "OWNER_DRAWING", amount: 5 });
    await expect(db.query("delete from cash_outs where id = $1", [o.body.cashOut.id])).rejects.toThrow(/never deleted/);
    await expect(db.query("update cash_outs set amount = 1 where id = $1", [o.body.cashOut.id])).rejects.toThrow(/only be cancelled/);
    await expect(db.query("update cash_counts set counted = 0")).rejects.toThrow(/append-only/);
  });
});
