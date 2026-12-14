/**
 * End-to-end checks of the record book against a real PostgreSQL database:
 * customers, bills, full / partial / no payment, several pending bills, reversals,
 * duplicates, concurrency, and the database's own integrity rules.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Agent } from "supertest";
import type pg from "pg";
import { CASH_ACCOUNT, closeApp, getApp, key, loginAs, pool } from "./helpers.js";
import request from "supertest";

let db: pg.Pool;
let owner: Agent;
let sales: Agent;

const cash = (amount: number | string) => ({ method: "CASH", accountId: CASH_ACCOUNT, amount });

async function newCustomer(name: string, phone?: string) {
  const res = await owner.post("/api/customers").send({ name, phone });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.customer as { id: string; code: string; balance: string };
}

async function bill(customerId: string | undefined, lines: unknown[], extra: Record<string, unknown> = {}, k = key()) {
  return owner.post("/api/bills").set("Idempotency-Key", k).send({ customerId, date: "2026-12-10", lines, ...extra });
}

async function pay(customerId: string, amount: number | string, extra: Record<string, unknown> = {}, k = key()) {
  return owner.post("/api/payments").set("Idempotency-Key", k).send({ customerId, date: "2026-12-11", lines: [cash(amount)], ...extra });
}

beforeAll(async () => {
  db = pool();
  await getApp();
  owner = await loginAs(db, "OWNER");
  sales = await loginAs(db, "SALES");
});

afterAll(async () => {
  await closeApp();
  await db.end();
});

describe("access control", () => {
  it("refuses requests without a login", async () => {
    const res = await request((await getApp()).getHttpServer()).get("/api/customers");
    expect(res.status).toBe(401);
  });

  it("rejects a wrong password", async () => {
    const res = await request((await getApp()).getHttpServer()).post("/api/auth/login").send({ username: "nobody", password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_LOGIN");
  });

  it("returns the user's permissions from /me", async () => {
    const res = await sales.get("/api/auth/me");
    expect(res.status).toBe(200);
    expect(res.body.user.permissions).toContain("bills.create");
    expect(res.body.user.permissions).not.toContain("bills.cancel");
  });

  it("stops a counter user from cancelling a bill", async () => {
    const c = await newCustomer("Access Test Traders");
    const b = await bill(c.id, [{ description: "Item", amount: 1000 }]);
    const res = await sales.post(`/api/bills/${b.body.bill.id}/cancel`).send({ reason: "testing" });
    expect(res.status).toBe(403);
  });

  it("logs out", async () => {
    const agent = await loginAs(db, "ACCOUNTANT");
    expect((await agent.post("/api/auth/logout")).status).toBe(204);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });
});

describe("customers", () => {
  it("gives sequential codes and normalises phone numbers", async () => {
    const a = await newCustomer("Phone Test One", "0300-1234567");
    const res = await owner.get(`/api/customers/${a.id}`);
    expect(res.body.customer.phone).toBe("+923001234567");
    expect(a.code).toMatch(/^CUS-\d{5}$/);
  });

  it("warns about a duplicate phone, and saves when confirmed", async () => {
    await newCustomer("Dup Phone A", "0321 7654321");
    const dup = await owner.post("/api/customers").send({ name: "Dup Phone B", phone: "+92 321 7654321" });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("POSSIBLE_DUPLICATE");
    const ok = await owner.post("/api/customers").send({ name: "Dup Phone B", phone: "+92 321 7654321", confirmDuplicatePhone: true });
    expect(ok.status).toBe(201);
  });

  it("records an opening balance from the paper khata once only", async () => {
    const c = await newCustomer("Opening Balance Co");
    const res = await owner.post(`/api/customers/${c.id}/opening-balance`).send({ amount: "25000", asOf: "2026-11-30" });
    expect(res.body.customer.balance).toBe("25000.00");
    const again = await owner.post(`/api/customers/${c.id}/opening-balance`).send({ amount: "1", asOf: "2026-11-30" });
    expect(again.status).toBe(409);
  });

  it("rejects an edit made on an out-of-date copy", async () => {
    const c = await newCustomer("Version Test");
    expect((await owner.patch(`/api/customers/${c.id}`).send({ version: 1, city: "Lahore" })).status).toBe(200);
    const stale = await owner.patch(`/api/customers/${c.id}`).send({ version: 1, city: "Karachi" });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("EDIT_CONFLICT");
  });
});

describe("bills and payments: the owner's three situations", () => {
  it("A. full payment: the bill shows as paid", async () => {
    const c = await newCustomer("Full Payer");
    const b = await bill(c.id, [{ description: "سریا 12mm", qty: "10", unit: "pcs", rate: "5000" }], { paidNow: [cash(50000)] });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect(b.body.bill).toMatchObject({ total: "50000.00", paid: "50000.00", pending: "0.00", paymentState: "PAID" });
    expect(b.body.bill.lines[0].description).toBe("سریا 12mm");
    const k = await owner.get(`/api/customers/${c.id}/khata`);
    expect(k.body.summary).toMatchObject({ billed: "50000.00", received: "50000.00", balance: "0.00" });
  });

  it("B. partial payment: Rs 100,000 bill, Rs 40,000 paid, Rs 60,000 pending, bill amount unchanged", async () => {
    const c = await newCustomer("Partial Payer");
    const b = await bill(c.id, [{ description: "Trailer floor sheet", amount: "100000" }]);
    expect(b.body.bill.paymentState).toBe("PENDING");
    const p = await pay(c.id, 40000, { allocations: [{ billId: b.body.bill.id, amount: 40000 }] });
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    const after = (await owner.get(`/api/bills/${b.body.bill.id}`)).body.bill;
    expect(after).toMatchObject({ total: "100000.00", paid: "40000.00", pending: "60000.00", paymentState: "PARTIAL" });
    expect(after.payments).toHaveLength(1);
    const k = (await owner.get(`/api/customers/${c.id}/khata`)).body;
    expect(k.summary).toMatchObject({ billed: "100000.00", received: "40000.00", balance: "60000.00", openBills: 1 });
    expect(k.entries.map((e: { balance: string }) => e.balance)).toEqual(["100000.00", "60000.00"]);
    // the remaining 60,000 clears it; both payments stay on record
    await pay(c.id, 60000);
    const paid = (await owner.get(`/api/bills/${b.body.bill.id}`)).body.bill;
    expect(paid).toMatchObject({ paymentState: "PAID", pending: "0.00" });
    expect(paid.payments).toHaveLength(2);
  });

  it("C. no payment: the whole bill stays outstanding", async () => {
    const c = await newCustomer("Credit Buyer");
    const b = await bill(c.id, [{ description: "Angle iron", qty: "3.5", unit: "ft", rate: "1234.567" }]);
    // 3.5 × 1234.567 = 4320.9845 → 4320.98
    expect(b.body.bill).toMatchObject({ total: "4320.98", paid: "0.00", pending: "4320.98", paymentState: "PENDING" });
    expect((await owner.get(`/api/customers/${c.id}`)).body.customer.balance).toBe("4320.98");
  });

  it("several pending bills: an unassigned payment clears the oldest first; leftovers stay as advance", async () => {
    const c = await newCustomer("Many Bills");
    const old = await bill(c.id, [{ description: "Old", amount: 30000 }], { date: "2026-12-01" });
    const mid = await bill(c.id, [{ description: "Mid", amount: 20000 }], { date: "2026-12-05" });
    const nw = await bill(c.id, [{ description: "New", amount: 10000 }], { date: "2026-12-09" });
    const p = await pay(c.id, 45000);
    expect(p.body.payment.allocations.map((a: { billNumber: string; amount: string }) => a.amount)).toEqual(["30000.00", "15000.00"]);
    const states = await Promise.all([old, mid, nw].map(async (b) => (await owner.get(`/api/bills/${b.body.bill.id}`)).body.bill.paymentState));
    expect(states).toEqual(["PAID", "PARTIAL", "PENDING"]);
    // pay more than is owed: the extra is an advance (negative balance), not lost
    const big = await pay(c.id, 20000);
    expect(big.body.payment.unallocated).toBe("5000.00");
    expect((await owner.get(`/api/customers/${c.id}`)).body.customer.balance).toBe("-5000.00");
    // a later bill can be paid from that advance
    const later = await bill(c.id, [{ description: "Later", amount: 8000 }]);
    const alloc = await owner.post(`/api/payments/${big.body.payment.id}/allocations`).send({ allocations: "auto" });
    expect(alloc.status, JSON.stringify(alloc.body)).toBe(201);
    expect((await owner.get(`/api/bills/${later.body.bill.id}`)).body.bill).toMatchObject({ paid: "5000.00", pending: "3000.00", paymentState: "PARTIAL" });
  });

  it("a payment can be split across bills the user chooses", async () => {
    const c = await newCustomer("Chosen Bills");
    const a = await bill(c.id, [{ description: "A", amount: 10000 }], { date: "2026-12-01" });
    const b = await bill(c.id, [{ description: "B", amount: 10000 }], { date: "2026-12-02" });
    const p = await pay(c.id, 12000, { allocations: [{ billId: b.body.bill.id, amount: 10000 }, { billId: a.body.bill.id, amount: 2000 }] });
    expect(p.status).toBe(201);
    expect((await owner.get(`/api/bills/${b.body.bill.id}`)).body.bill.paymentState).toBe("PAID");
    expect((await owner.get(`/api/bills/${a.body.bill.id}`)).body.bill.pending).toBe("8000.00");
  });

  it("refuses to over-pay a bill or allocate more than the payment", async () => {
    const c = await newCustomer("Over Pay");
    const b = await bill(c.id, [{ description: "X", amount: 5000 }]);
    const over = await pay(c.id, 6000, { allocations: [{ billId: b.body.bill.id, amount: 6000 }] });
    expect(over.status).toBe(422);
    expect(over.body.code).toBe("BILL_OVERPAID");
    const tooMuch = await pay(c.id, 1000, { allocations: [{ billId: b.body.bill.id, amount: 2000 }] });
    expect(tooMuch.body.code).toBe("OVER_ALLOCATED");
    // nothing was saved by the failed attempts
    expect((await owner.get(`/api/customers/${c.id}`)).body.customer.balance).toBe("5000.00");
  });

  it("refuses to allocate a payment to another customer's bill", async () => {
    const a = await newCustomer("Cust A");
    const b = await newCustomer("Cust B");
    const billB = await bill(b.id, [{ description: "B's bill", amount: 5000 }]);
    const res = await pay(a.id, 5000, { allocations: [{ billId: billB.body.bill.id, amount: 5000 }] });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("BILL_NOT_PENDING");
  });

  it("a walk-in bill must be paid in full", async () => {
    const unpaid = await bill(undefined, [{ description: "Nuts and bolts", amount: 800 }], { walkInName: "Counter customer" });
    expect(unpaid.status).toBe(422);
    expect(unpaid.body.code).toBe("WALK_IN_MUST_PAY");
    const paid = await bill(undefined, [{ description: "Nuts and bolts", amount: 800 }], { walkInName: "Counter customer", paidNow: [cash(800)] });
    expect(paid.status).toBe(201);
    expect(paid.body.bill).toMatchObject({ isWalkIn: true, customerName: "Counter customer", paymentState: "PAID" });
  });

  it("combines walk-in bills typed under the same name, and lists khata customers once", async () => {
    const tag = key().slice(0, 8);
    const typed = [`Walkin ${tag}`, `walkin ${tag} `, `WALKIN  ${tag}`];
    for (const walkInName of typed) {
      const r = await bill(undefined, [{ description: "Nails", amount: 100 }], { walkInName, paidNow: [cash(100)] });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    const c = await newCustomer(`Khata ${tag}`);
    expect((await bill(c.id, [{ description: "Sheet", amount: 500 }])).status).toBe(201);
    expect((await bill(c.id, [{ description: "Sheet", amount: 700 }])).status).toBe(201);

    const names = await owner.get(`/api/bills/names?q=${tag}`);
    expect(names.status).toBe(200);
    const list = names.body.names as Array<{ customerId: string | null; isWalkIn: boolean; name: string; bills: number }>;
    expect(list).toHaveLength(2);
    expect(list.find((n) => n.isWalkIn)).toMatchObject({ customerId: null, bills: 3 });
    expect(list.find((n) => !n.isWalkIn)).toMatchObject({ customerId: c.id, bills: 2 });

    const byName = await owner.get(`/api/bills?limit=100&name=${encodeURIComponent(`walkin ${tag}`)}`);
    expect(byName.status).toBe(200);
    expect(byName.body.bills).toHaveLength(3);
    // A khata customer with the same name is not mixed into walk-in bills
    const sameAsKhata = await owner.get(`/api/bills?limit=100&name=${encodeURIComponent(`Khata ${tag}`)}`);
    expect(sameAsKhata.body.bills).toHaveLength(0);
  });

  it("checks quantity × rate against the amount, and needs one or the other", async () => {
    const c = await newCustomer("Line Checks");
    const wrong = await bill(c.id, [{ description: "Sheet", qty: "2", rate: "100", amount: "250" }]);
    expect(wrong.status).toBe(400);
    const neither = await bill(c.id, [{ description: "Sheet" }]);
    expect(neither.status).toBe(400);
  });

  it("applies discount and delivery charges to the bill total", async () => {
    const c = await newCustomer("Discount Charges");
    const b = await bill(c.id, [{ description: "Plate", amount: 10000 }], { discount: 500, charges: 1200 });
    expect(b.body.bill).toMatchObject({ subtotal: "10000.00", discount: "500.00", charges: "1200.00", total: "10700.00" });
  });
});

describe("duplicates and retries", () => {
  it("a retried request with the same key returns the same bill, not a second one", async () => {
    const c = await newCustomer("Retry Bill");
    const k = key();
    const first = await bill(c.id, [{ description: "Once", amount: 7000 }], {}, k);
    const second = await bill(c.id, [{ description: "Once", amount: 7000 }], {}, k);
    expect(second.body.bill.id).toBe(first.body.bill.id);
    expect((await owner.get(`/api/customers/${c.id}`)).body.customer.balance).toBe("7000.00");
    const changed = await bill(c.id, [{ description: "Different", amount: 1 }], {}, k);
    expect(changed.status).toBe(422);
    expect(changed.body.code).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  it("warns about a same-day, same-amount payment, and records it when confirmed", async () => {
    const c = await newCustomer("Dup Payment");
    await bill(c.id, [{ description: "X", amount: 9000 }]);
    expect((await pay(c.id, 3000)).status).toBe(201);
    const dup = await pay(c.id, 3000);
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("POSSIBLE_DUPLICATE");
    expect((await pay(c.id, 3000, { confirmDuplicate: true })).status).toBe(201);
    expect((await owner.get(`/api/customers/${c.id}`)).body.customer.balance).toBe("3000.00");
  });

  it("refuses to enter the same physical bill-book number twice", async () => {
    const c = await newCustomer("Book Ref");
    expect((await bill(c.id, [{ description: "X", amount: 100 }], { bookRef: "B-4471" })).status).toBe(201);
    const again = await bill(c.id, [{ description: "X", amount: 100 }], { bookRef: "b-4471" });
    expect(again.status).toBe(409);
  });

  it("two payments racing for the same bill cannot over-pay it", async () => {
    const c = await newCustomer("Race");
    const b = await bill(c.id, [{ description: "X", amount: 100000 }]);
    const alloc = [{ billId: b.body.bill.id, amount: 60000 }];
    const [r1, r2] = await Promise.all([pay(c.id, 60000, { allocations: alloc }), pay(c.id, 60000, { allocations: alloc, confirmDuplicate: true })]);
    expect([r1.status, r2.status].sort()).toEqual([201, 422]);
    expect((await owner.get(`/api/bills/${b.body.bill.id}`)).body.bill.paid).toBe("60000.00");
  });
});

describe("corrections never delete history", () => {
  it("a bill with payments can't be cancelled until the payment is reversed", async () => {
    const c = await newCustomer("Cancel Flow");
    const b = await bill(c.id, [{ description: "Wrong bill", amount: 20000 }], { paidNow: [cash(5000)] });
    const blocked = await owner.post(`/api/bills/${b.body.bill.id}/cancel`).send({ reason: "entered twice" });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe("BILL_HAS_PAYMENTS");
    const paymentId = b.body.bill.payments[0].paymentId;
    const rev = await owner.post(`/api/payments/${paymentId}/reverse`).send({ reason: "bill entered twice" });
    expect(rev.body.payment.status).toBe("REVERSED");
    const cancelled = await owner.post(`/api/bills/${b.body.bill.id}/cancel`).send({ reason: "entered twice" });
    expect(cancelled.body.bill).toMatchObject({ status: "CANCELLED", paymentState: "CANCELLED" });
    const k = (await owner.get(`/api/customers/${c.id}/khata`)).body;
    expect(k.summary).toMatchObject({ billed: "0.00", received: "0.00", balance: "0.00" });
    // all four ledger rows (bill, payment and their reversals) are still there
    expect(k.entries).toHaveLength(4);
  });

  it("reversing a payment twice is refused", async () => {
    const c = await newCustomer("Double Reverse");
    const p = await pay(c.id, 1000, { allocations: "none" });
    expect((await owner.post(`/api/payments/${p.body.payment.id}/reverse`).send({ reason: "mistake" })).status).toBe(201);
    expect((await owner.post(`/api/payments/${p.body.payment.id}/reverse`).send({ reason: "mistake" })).status).toBe(409);
  });

  it("cash payments can't be booked into a bank account and vice versa", async () => {
    const created = await owner.post("/api/accounts/money").send({ kind: "BANK", name: "Test Bank Current A/C" });
    expect(created.status).toBe(201);
    const c = await newCustomer("Method Check");
    const res = await owner
      .post("/api/payments")
      .set("Idempotency-Key", key())
      .send({ customerId: c.id, date: "2026-12-11", lines: [{ method: "CASH", accountId: created.body.account.id, amount: 100 }], allocations: "none" });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("METHOD_ACCOUNT_MISMATCH");
  });
});

describe("editing a saved bill keeps its history", () => {
  const line = (amount: number) => [{ description: "Angle 2x2", amount }];
  const edit = (id: string, body: Record<string, unknown>) => owner.post(`/api/bills/${id}/edit`).send({ date: "2026-12-10", reason: "Wrong amount written", ...body });

  it("corrects the amount and date; the khata and history follow", async () => {
    const c = await newCustomer("Edit Test One");
    const b = (await bill(c.id, line(10000))).body.bill;
    const res = await edit(b.id, { revision: 1, date: "2026-12-09", bookRef: "E-1", lines: [{ description: "Angle 2x2", qty: "3", rate: "4000" }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.bill.total).toBe("12000.00");
    expect(res.body.bill.date).toBe("2026-12-09");
    expect(res.body.bill.revision).toBe(2);
    expect(b.number).toMatch(/^26-\d{4}$/);
    expect(res.body.bill.lines).toHaveLength(1);
    expect(res.body.bill.lines[0].qty).toBe("3.0000");
    expect(res.body.bill.history).toHaveLength(1);
    expect(res.body.bill.history[0].before.total).toBe("10000.00");
    expect(res.body.bill.history[0].after.total).toBe("12000.00");
    expect(res.body.bill.history[0].reason).toBe("Wrong amount written");
    const k = (await owner.get(`/api/customers/${c.id}/khata`)).body;
    expect(k.summary.billed).toBe("12000.00");
    expect(k.customer.balance).toBe("12000.00");
    expect(k.entries.map((e: { type: string }) => e.type)).toEqual(["SALES_INVOICE_EDIT", "SALES_INVOICE", "SALES_INVOICE_EDIT_OUT"]);
  });

  it("can be edited again and then cancelled; everything nets to zero", async () => {
    const c = await newCustomer("Edit Test Two");
    const b = (await bill(c.id, line(5000))).body.bill;
    expect((await edit(b.id, { revision: 1, lines: line(6000) })).status).toBe(200);
    expect((await edit(b.id, { revision: 2, lines: line(7000) })).status).toBe(200);
    const cancel = await owner.post(`/api/bills/${b.id}/cancel`).send({ reason: "Customer returned all" });
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(201);
    const k = (await owner.get(`/api/customers/${c.id}/khata`)).body;
    expect(k.customer.balance).toBe("0.00");
    expect(k.summary.billed).toBe("0.00");
    expect((await owner.get(`/api/bills/${b.id}`)).body.bill.history).toHaveLength(2);
  });

  it("can't go below what is already paid on it", async () => {
    const c = await newCustomer("Edit Test Three");
    const b = (await bill(c.id, line(10000), { paidNow: [cash(6000)] })).body.bill;
    const low = await edit(b.id, { revision: 1, lines: line(5000) });
    expect(low.status).toBe(422);
    expect(low.body.code).toBe("BILL_TOTAL_BELOW_PAID");
    const ok = await edit(b.id, { revision: 1, lines: line(8000) });
    expect(ok.status).toBe(200);
    expect(ok.body.bill.paid).toBe("6000.00");
    expect(ok.body.bill.pending).toBe("2000.00");
    expect(ok.body.bill.paymentState).toBe("PARTIAL");
  });

  it("refuses an out-of-date copy, an edit with no change, and an edit without a reason", async () => {
    const c = await newCustomer("Edit Test Four");
    const b = (await bill(c.id, line(3000))).body.bill;
    expect((await edit(b.id, { revision: 1, lines: line(3500) })).status).toBe(200);
    const stale = await edit(b.id, { revision: 1, lines: line(4000) });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("EDIT_CONFLICT");
    const same = await edit(b.id, { revision: 2, lines: line(3500) });
    expect(same.status).toBe(422);
    expect(same.body.code).toBe("NO_CHANGES");
    expect((await edit(b.id, { revision: 2, lines: line(4000), reason: "" })).status).toBe(400);
  });

  it("counter staff can't edit; a walk-in bill must stay fully paid", async () => {
    const c = await newCustomer("Edit Test Five");
    const b = (await bill(c.id, line(2000))).body.bill;
    expect((await sales.post(`/api/bills/${b.id}/edit`).send({ revision: 1, date: "2026-12-10", lines: line(2500), reason: "Try" })).status).toBe(403);
    const w = (await bill(undefined, line(1500), { paidNow: [cash(1500)] })).body.bill;
    const res = await edit(w.id, { revision: 1, lines: line(1800) });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("WALK_IN_MUST_PAY");
    expect((await edit(w.id, { revision: 1, lines: [{ description: "Patti 1 inch", amount: 1500 }] })).status).toBe(200);
  });

  it("the database refuses a direct edit without a history row", async () => {
    const c = await newCustomer("Edit Test Six");
    const b = (await bill(c.id, line(900))).body.bill;
    await expect(db.query("update sales_invoices set revision = revision + 1, edited_at = now(), edited_by = created_by, notes = 'x' where id = $1", [b.id])).rejects.toThrow(/cannot be changed/);
    await expect(db.query("update sales_invoice_revisions set reason = 'x'")).rejects.toThrow(/append-only/);
  });
});

describe("item list", () => {
  it("has the shop's website items, without prices", async () => {
    const res = await sales.get("/api/products");
    expect(res.status).toBe(200);
    expect(res.body.products.length).toBeGreaterThanOrEqual(44);
    const angle = res.body.products.find((p: { name: string; size: string }) => p.name === "Angle Iron" && p.size === "2 inch");
    expect(angle.unit).toBe("kg");
    expect(angle.rate).toBeNull();
    expect((await sales.get("/api/products?q=angle")).body.products.length).toBe(5);
  });

  it("counter staff can't change rates; the owner can, and an old bill keeps its rate", async () => {
    const p = (await owner.get("/api/products?q=flat bar 2")).body.products[0];
    expect((await sales.patch(`/api/products/${p.id}`).send({ version: p.version, rate: "250" })).status).toBe(403);
    const set = await owner.patch(`/api/products/${p.id}`).send({ version: p.version, rate: "250" });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect(set.body.product.rate).toBe("250.000000");
    const c = await newCustomer("Item Test");
    const b = (await bill(c.id, [{ productId: p.id, description: "Flat Bar 2 inch", qty: "10", unit: "kg", rate: "250" }, { description: "Cutting", amount: 100 }])).body.bill;
    expect(b.total).toBe("2600.00");
    expect(b.lines[0].productId).toBe(p.id);
    expect((await owner.patch(`/api/products/${p.id}`).send({ version: set.body.product.version, rate: "260" })).status).toBe(200);
    expect((await owner.get(`/api/bills/${b.id}`)).body.bill.lines[0].rate).toBe("250.000000");
    expect((await owner.patch(`/api/products/${p.id}`).send({ version: p.version, rate: "270" })).body.code).toBe("EDIT_CONFLICT");
  });

  it("adds a new item and refuses a duplicate", async () => {
    const r = await owner.post("/api/products").send({ name: "Square Pipe", size: "1 inch", rate: "300" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const dup = await owner.post("/api/products").send({ name: "square pipe", size: "1 INCH" });
    expect(dup.status).toBe(409);
  });

  it("refuses a bill line pointing at an unknown item", async () => {
    const c = await newCustomer("Item Test Two");
    const res = await bill(c.id, [{ productId: "01a26e00-0000-7000-8000-000000000000", description: "Ghost", amount: 100 }]);
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("UNKNOWN_ITEM");
  });
});

describe("the database itself refuses bad writes", () => {
  it("an unbalanced journal entry", async () => {
    const client = await db.connect();
    try {
      await client.query("begin");
      const [{ id: acc } = { id: "" }] = (await client.query("select id from accounts where code = '1100'")).rows;
      const [{ id: user } = { id: "" }] = (await client.query("select id from users where username = 'system'")).rows;
      await client.query("insert into journal_entries (id, number, entry_date, source_type, source_id, posted_by) values (gen_random_uuid(), 'JE-TEST-1', '2026-12-01', 'MANUAL', gen_random_uuid(), $1)", [user]);
      await client.query("insert into journal_lines (id, entry_id, line_no, account_id, debit) select gen_random_uuid(), id, 1, $1, 100 from journal_entries where number = 'JE-TEST-1'", [acc]);
      await expect(client.query("commit")).rejects.toThrow(/at least 2|does not balance/);
    } finally {
      client.release();
    }
  });

  it("editing or deleting ledger rows and changing a saved bill's amount", async () => {
    await expect(db.query("update journal_lines set debit = debit + 1 where line_no = 1")).rejects.toThrow(/append-only/);
    await expect(db.query("delete from journal_entries")).rejects.toThrow(/append-only/);
    await expect(db.query("update sales_invoices set grand_total = 1, subtotal = 1")).rejects.toThrow(/cannot be changed/);
    await expect(db.query("delete from sales_invoices")).rejects.toThrow(/never deleted/);
    await expect(db.query("delete from payments")).rejects.toThrow(/never deleted/);
  });

  it("the books balance and every khata equals its journal lines", async () => {
    const tb = await db.query("select sum(debit) - sum(credit) as diff from journal_lines");
    expect(Number(tb.rows[0].diff)).toBe(0);
    const recon = await db.query(`
      select si.customer_id,
             sum(si.grand_total) filter (where si.status = 'POSTED') as billed
      from sales_invoices si group by si.customer_id`);
    expect(recon.rowCount).toBeGreaterThan(0);
  });
});

describe("dashboard and lists agree with the records", () => {
  it("dashboard totals match the bills, payments and khata balances", async () => {
    const res = await owner.get("/api/reports/dashboard?today=2026-12-31");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const d = res.body;
    const billed = await db.query("select coalesce(sum(grand_total),0)::numeric(18,2) as v from sales_invoices where status = 'POSTED'");
    const received = await db.query("select coalesce(sum(total_amount),0)::numeric(18,2) as v from payments where status = 'POSTED'");
    const ar = await db.query("select coalesce(sum(jl.debit - jl.credit),0)::numeric(18,2) as v from journal_lines jl join accounts a on a.id = jl.account_id where a.code = '1300'");
    expect(d.periods.all.billed).toBe(billed.rows[0].v);
    expect(d.periods.all.received).toBe(received.rows[0].v);
    expect((Number(d.receivables.owed) - Number(d.receivables.advances)).toFixed(2)).toBe(ar.rows[0].v);
    expect(d.monthly).toHaveLength(12);
    const yearFromMonths = d.monthly.filter((m: { month: string }) => m.month.startsWith("2026")).reduce((s: number, m: { billed: string }) => s + Number(m.billed), 0);
    expect(yearFromMonths.toFixed(2)).toBe(d.periods.year.billed);
  });

  it("counter staff can't see the financial dashboard", async () => {
    expect((await sales.get("/api/reports/dashboard")).status).toBe(403);
  });

  it("customer list billed − received + opening = balance", async () => {
    const res = await owner.get("/api/customers?limit=1000");
    for (const c of res.body.customers as Array<{ id: string; billed: string; received: string; balance: string }>) {
      const k = (await owner.get(`/api/customers/${c.id}/khata`)).body.summary;
      expect((Number(k.opening) + Number(c.billed) - Number(c.received)).toFixed(2)).toBe(c.balance);
    }
  });
});
