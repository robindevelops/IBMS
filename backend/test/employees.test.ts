/**
 * Employee advances & Eidi against a real PostgreSQL database: balances, the
 * recoverable / gift split, repayments, signatures, reversals, reports and the rules.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Agent } from "supertest";
import type pg from "pg";
import { deflateSync } from "node:zlib";
import { CASH_ACCOUNT, closeApp, getApp, key, loginAs, pool } from "./helpers.js";

let db: pg.Pool;
let owner: Agent;
let accountant: Agent;
let sales: Agent;

/** A real (tiny, but over 200 bytes) PNG, like the drawing pad sends. */
function png(seed: number): string {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const w = 64;
  const h = 16;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  const raw = Buffer.alloc((w + 1) * h);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 37 + seed * 101) % 251;
  const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 0 })), chunk("IEND", Buffer.alloc(0))]);
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

async function newEmployee(name: string, agent = owner) {
  const res = await agent.post("/api/employees").send({ fullName: name, designation: "Helper", joiningDate: "2026-01-10" });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.employee as { id: string; code: string; version: number };
}

function give(employeeId: string, type: string, amount: number, extra: Record<string, unknown> = {}, k = key(), agent = owner) {
  return agent
    .post("/api/employee-transactions")
    .set("Idempotency-Key", k)
    .send({ employeeId, date: "2026-12-01", type, amount, method: "CASH", accountId: CASH_ACCOUNT, description: `${type} test`, ...extra });
}

async function totals(id: string) {
  const res = await owner.get(`/api/employees/${id}`);
  expect(res.status).toBe(200);
  return res.body.employee.totals as Record<string, string>;
}

beforeAll(async () => {
  db = pool();
  await getApp();
  owner = await loginAs(db, "OWNER");
  accountant = await loginAs(db, "ACCOUNTANT");
  sales = await loginAs(db, "SALES");
});

afterAll(async () => {
  await closeApp();
  await db.end();
});

describe("employees", () => {
  it("adds, edits, deactivates and reactivates an employee", async () => {
    const e = await newEmployee("Bilal Test");
    expect(e.code).toMatch(/^EMP-\d{3}$/);
    const edit = await owner.patch(`/api/employees/${e.id}`).send({ version: e.version, phone: "0300-1112223", designation: "Cutter" });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    expect(edit.body.employee.designation).toBe("Cutter");
    const stale = await owner.patch(`/api/employees/${e.id}`).send({ version: e.version, notes: "old version" });
    expect(stale.status).toBe(409);
    const off = await owner.patch(`/api/employees/${e.id}`).send({ version: edit.body.employee.version, status: "INACTIVE" });
    expect(off.body.employee.status).toBe("INACTIVE");
    const on = await owner.patch(`/api/employees/${e.id}`).send({ version: off.body.employee.version, status: "ACTIVE" });
    expect(on.body.employee.status).toBe("ACTIVE");
  });

  it("counts advances as owed, but Eidi and bonus never", async () => {
    const e = await newEmployee("Kamran Test");
    expect((await give(e.id, "SALARY_ADVANCE", 5000)).status).toBe(201);
    expect((await give(e.id, "EMERGENCY_LOAN", 3000)).status).toBe(201);
    expect((await give(e.id, "EIDI", 2000)).status).toBe(201);
    expect((await give(e.id, "BONUS", 1500)).status).toBe(201);
    expect((await give(e.id, "GIFT", 500)).status).toBe(201);
    const t = await totals(e.id);
    expect(t).toMatchObject({ advances: "8000.00", repayments: "0.00", outstanding: "8000.00", eidi: "2000.00", bonus: "1500.00", other: "500.00" });

    // Ledger: advances on 1400, Eidi on the staff expense account, cash down by all of it
    const { rows } = await db.query(
      `select a.code, sum(jl.debit - jl.credit)::numeric(18,2)::text as b
       from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id
       join employee_transactions t on t.id = je.source_id and je.source_type = 'EMPLOYEE_TX'
       where t.employee_id = $1 group by a.code order by a.code`,
      [e.id],
    );
    expect(Object.fromEntries(rows.map((r) => [r.code, r.b]))).toEqual({ "1100": "-12000.00", "1400": "8000.00", "5700": "2000.00", "5710": "1500.00", "5720": "500.00" });
  });

  it("takes repayments only up to what is owed", async () => {
    const e = await newEmployee("Usman Test");
    await give(e.id, "SALARY_ADVANCE", 4000);
    expect((await give(e.id, "REPAYMENT", 1500)).status).toBe(201);
    expect((await totals(e.id)).outstanding).toBe("2500.00");
    const tooMuch = await give(e.id, "REPAYMENT", 2600);
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.code).toBe("REPAYMENT_TOO_HIGH");
    expect((await give(e.id, "REPAYMENT", 2500)).status).toBe(201);
    expect((await totals(e.id)).outstanding).toBe("0.00");

    const gifted = await newEmployee("Gift Only Test");
    await give(gifted.id, "EIDI", 3000);
    const r = await give(gifted.id, "REPAYMENT", 100);
    expect(r.status).toBe(422); // Eidi is not a debt, so nothing to repay
  });

  it("records the same transaction once on a retry", async () => {
    const e = await newEmployee("Retry Test");
    const k = key();
    const a = await give(e.id, "SALARY_ADVANCE", 1000, {}, k);
    const b = await give(e.id, "SALARY_ADVANCE", 1000, {}, k);
    expect(b.body.transaction.id).toBe(a.body.transaction.id);
    expect((await totals(e.id)).advances).toBe("1000.00");
  });

  it("stores the signature with the transaction and never replaces it silently", async () => {
    const e = await newEmployee("Signer Test");
    const signed = await give(e.id, "EIDI", 2500, { signature: png(1) });
    expect(signed.status, JSON.stringify(signed.body)).toBe(201);
    expect(signed.body.transaction.signed).toBe(true);
    const unsigned = await give(e.id, "SALARY_ADVANCE", 1000);
    expect(unsigned.body.transaction.signed).toBe(false);

    const list = await owner.get(`/api/employee-transactions?employeeId=${e.id}`);
    const flags = Object.fromEntries(list.body.transactions.map((t: { id: string; signed: boolean }) => [t.id, t.signed]));
    expect(flags[unsigned.body.transaction.id]).toBe(false);

    // Sign later, then try to replace without and with a reason
    const tid = unsigned.body.transaction.id;
    expect((await owner.post(`/api/employee-transactions/${tid}/signature`).send({ image: png(2) })).status).toBe(200);
    const noReason = await owner.post(`/api/employee-transactions/${tid}/signature`).send({ image: png(3) });
    expect(noReason.status).toBe(422);
    const replaced = await owner.post(`/api/employee-transactions/${tid}/signature`).send({ image: png(3), reason: "Employee signed in the wrong box" });
    expect(replaced.status).toBe(200);
    const detail = await owner.get(`/api/employee-transactions/${tid}`);
    expect(detail.body.transaction.signature.image).toBe(png(3));
    expect(detail.body.transaction.signatureHistory).toHaveLength(1);
    const audit = await db.query("select action from audit_logs where entity_id = $1 order by id", [tid]);
    expect(audit.rows.map((r) => r.action)).toEqual(expect.arrayContaining(["EMPLOYEE_SIGNATURE_ADDED", "EMPLOYEE_SIGNATURE_REPLACED"]));

    // Not an image / empty drawing
    expect((await give(e.id, "BONUS", 10, { signature: "data:image/png;base64,AAAA" })).status).toBe(422);
    expect((await give(e.id, "BONUS", 10, { signature: "data:text/html;base64,AAAA" })).status).toBe(400);
  });

  it("reverses a mistake without deleting it, and protects repaid advances", async () => {
    const e = await newEmployee("Reverse Test");
    const adv = await give(e.id, "SALARY_ADVANCE", 3000);
    await give(e.id, "REPAYMENT", 1000);
    const blocked = await owner.post(`/api/employee-transactions/${adv.body.transaction.id}/reverse`).send({ reason: "Wrong person" });
    expect(blocked.status).toBe(409);

    const eidi = await give(e.id, "EIDI", 2000);
    const rev = await owner.post(`/api/employee-transactions/${eidi.body.transaction.id}/reverse`).send({ reason: "Entered twice" });
    expect(rev.status, JSON.stringify(rev.body)).toBe(200);
    expect(rev.body.transaction.status).toBe("REVERSED");
    expect((await totals(e.id)).eidi).toBe("0.00");
    expect((await owner.post(`/api/employee-transactions/${eidi.body.transaction.id}/reverse`).send({ reason: "again" })).status).toBe(409);
    const list = await owner.get(`/api/employee-transactions?employeeId=${e.id}`);
    expect(list.body.transactions.some((t: { id: string; status: string }) => t.id === eidi.body.transaction.id && t.status === "REVERSED")).toBe(true);
  });

  it("only lets an inactive employee repay", async () => {
    const e = await newEmployee("Leaver Test");
    await give(e.id, "SALARY_ADVANCE", 2000);
    const cur = await owner.get(`/api/employees/${e.id}`);
    await owner.patch(`/api/employees/${e.id}`).send({ version: cur.body.employee.version, status: "INACTIVE" });
    const adv = await give(e.id, "SALARY_ADVANCE", 100);
    expect(adv.status).toBe(409);
    expect(adv.body.code).toBe("EMPLOYEE_INACTIVE");
    expect((await give(e.id, "REPAYMENT", 2000)).status).toBe(201);
  });

  it("filters transactions and reports by month", async () => {
    const e = await newEmployee("Report Test");
    await give(e.id, "EIDI", 700, { date: "2026-03-30" });
    await give(e.id, "SALARY_ADVANCE", 900, { date: "2026-03-05", method: "CASH" });
    const f = await owner.get(`/api/employee-transactions?employeeId=${e.id}&type=EIDI&from=2026-03-01&to=2026-03-31&method=CASH`);
    expect(f.body.transactions).toHaveLength(1);
    expect(f.body.totals.eidi).toBe("700.00");
    const r = await owner.get("/api/employees/report?year=2026");
    const march = r.body.months.find((m: { month: number }) => m.month === 3);
    expect(Number(march.eidi)).toBeGreaterThanOrEqual(700);
    const s = await owner.get("/api/employees/summary");
    expect(s.status).toBe(200);
    expect(s.body.owing.some((o: { id: string }) => o.id === e.id)).toBe(true);
  });

  it("checks permissions, bad input and future dates", async () => {
    const e = await newEmployee("Rules Test");
    expect((await sales.get("/api/employees")).status).toBe(403);
    expect((await accountant.post("/api/employees").send({ fullName: "Not Allowed" })).status).toBe(403);
    const paid = await give(e.id, "BONUS", 100, {}, key(), accountant);
    expect(paid.status).toBe(201);
    expect((await accountant.post(`/api/employee-transactions/${paid.body.transaction.id}/reverse`).send({ reason: "nope" })).status).toBe(403);
    expect((await give(e.id, "SALARY_ADVANCE", 0)).status).toBe(400);
    expect((await give(e.id, "SALARY_ADVANCE", 100, { description: "" })).status).toBe(400);
    expect((await give(e.id, "SALARY_ADVANCE", 100, { date: "2099-01-01" })).status).toBe(422);
    expect((await give(e.id, "SALARY_ADVANCE", 100, { method: "BANK_TRANSFER" })).status).toBe(422); // cash account with a bank method
  });

  it("never lets the database delete or edit employee records", async () => {
    const e = await newEmployee("Db Rules Test");
    const t = await give(e.id, "EIDI", 50, { signature: png(9) });
    await expect(db.query("delete from employees where id = $1", [e.id])).rejects.toThrow(/never deleted/);
    await expect(db.query("delete from employee_transactions where id = $1", [t.body.transaction.id])).rejects.toThrow(/never deleted/);
    await expect(db.query("update employee_transactions set amount = 1 where id = $1", [t.body.transaction.id])).rejects.toThrow(/only be reversed/);
    await expect(db.query("update employee_signatures set image = 'x'")).rejects.toThrow(/append-only/);
  });

  it("keeps employee balances equal to the Employee Advances ledger account", async () => {
    const { rows: gl } = await db.query("select coalesce(sum(jl.debit - jl.credit),0)::numeric(18,2)::text as b from journal_lines jl join accounts a on a.id = jl.account_id where a.code = '1400'");
    const all = await owner.get("/api/employees/summary");
    expect(all.body.totals.outstanding).toBe(gl[0].b);
  });
});
