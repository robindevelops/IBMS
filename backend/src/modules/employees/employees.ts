import { createHash } from "node:crypto";
import { Body, Controller, Get, Headers, HttpCode, Injectable, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db, type Tx } from "../../platform/database/database.module.js";
import { accounts, employeeSignatures, employeeTransactions, employees } from "../../platform/database/schema/index.js";
import { AppError, notFound, parse } from "../../platform/http/errors.js";
import { fromPaisa, toPaisa } from "../../platform/http/money.js";
import { actorOf, RequirePermission, type AuthedRequest } from "../../platform/iam/auth.js";
import { AuditService, IdempotencyService, NumberingService, type Actor } from "../../platform/platform-services.js";
import { uuidv7 } from "../../platform/uuid.js";
import { ACCOUNT, LedgerService } from "../ledger/ledger.js";
import { isoDateSchema, moneyInputSchema, uuidSchema } from "../parties/customers.js";
import { METHOD_ACCOUNT_KINDS, METHODS, requireIdempotencyKey } from "../payments/payments.js";

/**
 * Employee advances & Eidi (the shop's staff register, digitised).
 *
 * Rules:
 * - Recoverable (salary advance, emergency loan, other advance): Dr Employee Advances, Cr money account.
 *   Adds to what the employee owes.
 * - Non-recoverable (Eidi, bonus, gift, other assistance): Dr staff expense, Cr money account.
 *   A shop expense; never employee debt.
 * - Repayment: Dr money account, Cr Employee Advances. Can't exceed what is owed.
 * - A mistake is reversed with a mirror ledger entry; nothing is edited or deleted.
 * What an employee owes is always computed from their posted transactions, never stored.
 */

export const EMPLOYEE_TX_TYPES = ["SALARY_ADVANCE", "EMERGENCY_LOAN", "OTHER_ADVANCE", "EIDI", "BONUS", "GIFT", "OTHER_ASSISTANCE", "REPAYMENT"] as const;
type TxType = (typeof EMPLOYEE_TX_TYPES)[number];
type Category = "RECOVERABLE" | "NON_RECOVERABLE" | "REPAYMENT";

const CATEGORY: Record<TxType, Category> = {
  SALARY_ADVANCE: "RECOVERABLE",
  EMERGENCY_LOAN: "RECOVERABLE",
  OTHER_ADVANCE: "RECOVERABLE",
  EIDI: "NON_RECOVERABLE",
  BONUS: "NON_RECOVERABLE",
  GIFT: "NON_RECOVERABLE",
  OTHER_ASSISTANCE: "NON_RECOVERABLE",
  REPAYMENT: "REPAYMENT",
};
const TYPE_LABELS: Record<TxType, string> = {
  SALARY_ADVANCE: "Salary advance",
  EMERGENCY_LOAN: "Emergency loan",
  OTHER_ADVANCE: "Other advance",
  EIDI: "Eid Eidi",
  BONUS: "Bonus",
  GIFT: "Gift",
  OTHER_ASSISTANCE: "Other assistance",
  REPAYMENT: "Repayment",
};
/** Which ledger account the debit (or, for a repayment, the credit) goes to */
const COUNTER_ACCOUNT: Record<TxType, string> = {
  SALARY_ADVANCE: ACCOUNT.EMPLOYEE_ADVANCES,
  EMERGENCY_LOAN: ACCOUNT.EMPLOYEE_ADVANCES,
  OTHER_ADVANCE: ACCOUNT.EMPLOYEE_ADVANCES,
  REPAYMENT: ACCOUNT.EMPLOYEE_ADVANCES,
  EIDI: ACCOUNT.STAFF_EIDI,
  BONUS: ACCOUNT.STAFF_BONUSES,
  GIFT: ACCOUNT.STAFF_GIFTS,
  OTHER_ASSISTANCE: ACCOUNT.STAFF_GIFTS,
};

const MAX_SIGNATURE_BYTES = 300_000;

const employeeSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the full name").max(120),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[0-9+\-\s]*$/, "Use digits only")
    .optional()
    .transform((v) => v || undefined),
  designation: z.string().trim().max(80).optional().transform((v) => v || undefined),
  joiningDate: isoDateSchema.optional(),
  notes: z.string().trim().max(500).optional().transform((v) => v || undefined),
});
const updateEmployeeSchema = employeeSchema.partial().extend({ version: z.number().int().positive(), status: z.enum(["ACTIVE", "INACTIVE"]).optional() });

const listEmployeesSchema = z.object({ q: z.string().trim().max(100).optional(), status: z.enum(["ACTIVE", "INACTIVE", "ALL"]).default("ALL") });

const signatureImage = z
  .string()
  .max(Math.ceil((MAX_SIGNATURE_BYTES * 4) / 3) + 40, "The signature image is too large")
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/, "The signature must be a PNG image");

const txSchema = z.object({
  employeeId: uuidSchema,
  date: isoDateSchema,
  type: z.enum(EMPLOYEE_TX_TYPES),
  amount: moneyInputSchema.refine((p) => p > 0, "Amount must be more than zero"),
  method: z.enum(METHODS),
  accountId: uuidSchema,
  description: z.string().trim().min(2, "Write what it is for").max(300),
  notes: z.string().trim().max(500).optional(),
  /** The employee's signature, drawn on screen when they receive / return the money */
  signature: signatureImage.optional(),
});
const signSchema = z.object({ image: signatureImage, reason: z.string().trim().max(300).optional() });
const reverseSchema = z.object({ reason: z.string().trim().min(3, "Give a reason").max(300), date: isoDateSchema.optional() });
const txListSchema = z.object({
  employeeId: uuidSchema.optional(),
  type: z.enum(EMPLOYEE_TX_TYPES).optional(),
  category: z.enum(["RECOVERABLE", "NON_RECOVERABLE", "REPAYMENT"]).optional(),
  method: z.enum(METHODS).optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  includeReversed: z.enum(["true", "false"]).default("true"),
  limit: z.coerce.number().int().min(1).max(2000).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});
const reportSchema = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });

/** Checks a drawn signature really is a small PNG and returns its fingerprint. */
function checkSignature(image: string): string {
  const bytes = Buffer.from(image.slice("data:image/png;base64,".length), "base64");
  const png = bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!png) throw new AppError(422, "BAD_SIGNATURE", "The signature must be a PNG image");
  if (bytes.length > MAX_SIGNATURE_BYTES) throw new AppError(422, "BAD_SIGNATURE", "The signature image is too large");
  if (bytes.length < 200) throw new AppError(422, "BAD_SIGNATURE", "The signature looks empty. Ask the employee to sign again.");
  return createHash("sha256").update(bytes).digest("hex");
}

async function todayPK(db: Db | Tx): Promise<string> {
  const [r] = (await db.execute<{ d: string }>(sql`select (now() at time zone 'Asia/Karachi')::date::text as d`)).rows;
  return r!.d;
}

/** Per-employee totals from posted transactions (rupees as strings). */
const totalsSql = (employeeIdSql: ReturnType<typeof sql>) => sql`
  select
    coalesce(sum(amount) filter (where category = 'RECOVERABLE'), 0)::numeric(18,2)::text as advances,
    coalesce(sum(amount) filter (where category = 'REPAYMENT'), 0)::numeric(18,2)::text as repayments,
    (coalesce(sum(amount) filter (where category = 'RECOVERABLE'), 0) - coalesce(sum(amount) filter (where category = 'REPAYMENT'), 0))::numeric(18,2)::text as outstanding,
    coalesce(sum(amount) filter (where type = 'EIDI'), 0)::numeric(18,2)::text as eidi,
    coalesce(sum(amount) filter (where type = 'BONUS'), 0)::numeric(18,2)::text as bonus,
    coalesce(sum(amount) filter (where type in ('GIFT','OTHER_ASSISTANCE')), 0)::numeric(18,2)::text as other
  from employee_transactions where status = 'POSTED' and employee_id = ${employeeIdSql}`;

type Totals = {
  advances: string;
  repayments: string;
  outstanding: string;
  eidi: string;
  bonus: string;
  other: string;
};

@Injectable()
export class EmployeesService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ledger: LedgerService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  // ── Employees ──

  async list(query: unknown) {
    const q = parse(listEmployeesSchema, query);
    const like = q.q ? `%${q.q.replace(/[%_\\]/g, "\\$&")}%` : null;
    const rows = (
      await this.db.execute<Record<string, unknown>>(sql`
        select e.id, e.code, e.full_name as "fullName", e.phone, e.designation, e.joining_date::text as "joiningDate", e.status, e.notes, e.version,
          t.advances, t.repayments, t.outstanding, t.eidi, t.bonus, t.other,
          (select count(*)::int from employee_transactions x where x.employee_id = e.id and x.status = 'POSTED'
             and not exists (select 1 from employee_signatures s where s.transaction_id = x.id)) as unsigned,
          (select max(x.tx_date)::text from employee_transactions x where x.employee_id = e.id) as "lastActivity"
        from employees e
        cross join lateral (${totalsSql(sql`e.id`)}) t
        where (${q.status} = 'ALL' or e.status = ${q.status})
          and (${like}::text is null or e.full_name ilike ${like} or e.code ilike ${like} or coalesce(e.phone,'') ilike ${like} or coalesce(e.designation,'') ilike ${like})
        order by e.status, e.full_name`)
    ).rows;
    return { employees: rows };
  }

  async create(actor: Actor, body: unknown) {
    const input = parse(employeeSchema, body);
    return this.db.transaction(async (tx) => {
      const id = uuidv7();
      const code = await this.numbering.next(tx, "EMPLOYEE", "EMP", 0, 3);
      await tx.insert(employees).values({ id, code, fullName: input.fullName, phone: input.phone ?? null, designation: input.designation ?? null, joiningDate: input.joiningDate ?? null, notes: input.notes ?? null, createdBy: actor.userId });
      await this.audit.log(tx, actor, "EMPLOYEE_CREATED", "employee", id, { code, ...input });
      return { employee: await this.getEmployee(tx, id) };
    });
  }

  async update(actor: Actor, id: string, body: unknown) {
    const input = parse(updateEmployeeSchema, body);
    return this.db.transaction(async (tx) => {
      const [e] = await tx.select().from(employees).where(eq(employees.id, id)).for("update");
      if (!e) throw notFound("Employee");
      if (e.version !== input.version) throw new AppError(409, "EDIT_CONFLICT", "Someone else changed this employee. Reload and try again.");
      const { version: _v, ...changes } = input;
      const set = {
        ...(changes.fullName !== undefined && { fullName: changes.fullName }),
        ...("phone" in changes && { phone: changes.phone ?? null }),
        ...("designation" in changes && { designation: changes.designation ?? null }),
        ...("joiningDate" in changes && { joiningDate: changes.joiningDate ?? null }),
        ...("notes" in changes && { notes: changes.notes ?? null }),
        ...(changes.status !== undefined && { status: changes.status }),
      };
      await tx.update(employees).set({ ...set, version: e.version + 1, updatedAt: new Date() }).where(eq(employees.id, id));
      const before = { fullName: e.fullName, phone: e.phone, designation: e.designation, joiningDate: e.joiningDate, notes: e.notes, status: e.status };
      await this.audit.log(tx, actor, changes.status && changes.status !== e.status ? (changes.status === "ACTIVE" ? "EMPLOYEE_ACTIVATED" : "EMPLOYEE_DEACTIVATED") : "EMPLOYEE_UPDATED", "employee", id, set, before);
      return { employee: await this.getEmployee(tx, id) };
    });
  }

  private async getEmployee(db: Db | Tx, id: string) {
    const [e] = await db.select().from(employees).where(eq(employees.id, id));
    if (!e) throw notFound("Employee");
    const [t] = (await db.execute<Totals>(totalsSql(sql`${id}::uuid`))).rows;
    return { id: e.id, code: e.code, fullName: e.fullName, phone: e.phone, designation: e.designation, joiningDate: e.joiningDate, status: e.status, notes: e.notes, version: e.version, createdAt: e.createdAt, totals: t! };
  }

  async profile(id: string) {
    const employee = await this.getEmployee(this.db, id);
    const { transactions } = await this.listTransactions({ employeeId: id, limit: 2000 });
    return { employee, transactions };
  }

  // ── Transactions ──

  async listTransactions(query: unknown) {
    const q = parse(txListSchema, query);
    const where = sql`
      (${q.employeeId ?? null}::uuid is null or t.employee_id = ${q.employeeId ?? null}::uuid)
      and (${q.type ?? null}::text is null or t.type = ${q.type ?? null})
      and (${q.category ?? null}::text is null or t.category = ${q.category ?? null})
      and (${q.method ?? null}::text is null or t.method = ${q.method ?? null})
      and (${q.from ?? null}::date is null or t.tx_date >= ${q.from ?? null}::date)
      and (${q.to ?? null}::date is null or t.tx_date <= ${q.to ?? null}::date)
      and (${q.includeReversed} = 'true' or t.status = 'POSTED')`;
    const rows = (
      await this.db.execute<Record<string, unknown>>(sql`
        select t.id, t.number, t.employee_id as "employeeId", e.full_name as "employeeName", e.code as "employeeCode",
          t.tx_date::text as date, t.type, t.category, t.amount::text as amount, t.method, a.name as "accountName",
          t.description, t.notes, t.status, t.reverse_reason as "reverseReason", t.created_at as "createdAt", u.full_name as "recordedBy",
          exists (select 1 from employee_signatures s where s.transaction_id = t.id) as signed,
          count(*) over ()::int as "totalRows"
        from employee_transactions t
        join employees e on e.id = t.employee_id
        join accounts a on a.id = t.account_id
        join users u on u.id = t.created_by
        where ${where}
        order by t.tx_date desc, t.created_at desc
        limit ${q.limit} offset ${q.offset}`)
    ).rows;
    const [totals] = (
      await this.db.execute<Record<string, string | number>>(sql`
        select
          coalesce(sum(amount) filter (where category = 'RECOVERABLE'), 0)::numeric(18,2)::text as advances,
          coalesce(sum(amount) filter (where category = 'REPAYMENT'), 0)::numeric(18,2)::text as repayments,
          coalesce(sum(amount) filter (where type = 'EIDI'), 0)::numeric(18,2)::text as eidi,
          coalesce(sum(amount) filter (where type = 'BONUS'), 0)::numeric(18,2)::text as bonus,
          coalesce(sum(amount) filter (where type in ('GIFT','OTHER_ASSISTANCE')), 0)::numeric(18,2)::text as other,
          count(*)::int as count
        from employee_transactions t where ${where} and t.status = 'POSTED'`)
    ).rows;
    return { transactions: rows.map(({ totalRows: _t, ...r }) => r), total: (rows[0]?.totalRows as number | undefined) ?? 0, totals };
  }

  async getTransaction(id: string) {
    const [t] = (
      await this.db.execute<Record<string, unknown>>(sql`
        select t.id, t.number, t.employee_id as "employeeId", e.full_name as "employeeName", e.code as "employeeCode", e.designation,
          t.tx_date::text as date, t.type, t.category, t.amount::text as amount, t.method, a.name as "accountName",
          t.description, t.notes, t.status, t.reverse_reason as "reverseReason", t.reversed_at as "reversedAt", ru.full_name as "reversedBy",
          t.created_at as "createdAt", u.full_name as "recordedBy"
        from employee_transactions t
        join employees e on e.id = t.employee_id
        join accounts a on a.id = t.account_id
        join users u on u.id = t.created_by
        left join users ru on ru.id = t.reversed_by
        where t.id = ${id}`)
    ).rows;
    if (!t) throw notFound("Transaction");
    const sigs = (
      await this.db.execute<{ id: string; image: string; sha256: string; replaceReason: string | null; createdAt: string; by: string }>(sql`
        select s.id, s.image, s.sha256, s.replace_reason as "replaceReason", s.created_at as "createdAt", u.full_name as by
        from employee_signatures s join users u on u.id = s.created_by
        where s.transaction_id = ${id} order by s.created_at desc, s.id desc`)
    ).rows;
    const [current, ...earlier] = sigs;
    return {
      transaction: {
        ...t,
        signature: current ?? null,
        // Earlier signatures are kept for the audit trail; their images are not sent again.
        signatureHistory: earlier.map(({ image: _i, ...rest }) => rest),
      },
    };
  }

  async createTransaction(actor: Actor, key: string, body: unknown) {
    const input = parse(txSchema, body);
    const sigHash = input.signature ? checkSignature(input.signature) : null;
    return this.db.transaction((tx) =>
      this.idempotency.run(tx, { key, userId: actor.userId, endpoint: "POST /employee-transactions", body, status: 201 }, async () => {
        if (input.date > (await todayPK(tx))) throw new AppError(422, "FUTURE_DATE", "The date can't be in the future");
        // One employee at a time, so two repayments can't both pass the "owed" check.
        const [emp] = await tx.select().from(employees).where(eq(employees.id, input.employeeId)).for("update");
        if (!emp) throw notFound("Employee");
        const category = CATEGORY[input.type];
        if (emp.status !== "ACTIVE" && category !== "REPAYMENT") {
          throw new AppError(409, "EMPLOYEE_INACTIVE", `${emp.fullName} is deactivated. Only repayments can be recorded; reactivate to give money.`);
        }
        const [money] = await tx.select().from(accounts).where(eq(accounts.id, input.accountId));
        if (!money || !money.moneyKind || !money.isActive) throw new AppError(422, "BAD_ACCOUNT", "Choose a cash, bank or wallet account");
        if (!METHOD_ACCOUNT_KINDS[input.method].includes(money.moneyKind as "CASH")) {
          throw new AppError(422, "METHOD_ACCOUNT_MISMATCH", `${money.name} can't be used for this payment method`);
        }
        if (category === "REPAYMENT") {
          const [t] = (await tx.execute<Totals>(totalsSql(sql`${emp.id}::uuid`))).rows;
          const owed = toPaisa(t!.outstanding);
          if (input.amount > owed) {
            throw new AppError(422, "REPAYMENT_TOO_HIGH", owed === 0 ? `${emp.fullName} owes nothing, so there is nothing to repay.` : `${emp.fullName} owes only Rs ${fromPaisa(owed)}. A repayment can't be more than that.`);
          }
        }

        const id = uuidv7();
        const number = await this.numbering.next(tx, "EMPLOYEE_TX", "ET", Number(input.date.slice(0, 4)), 4);
        await tx.insert(employeeTransactions).values({
          id,
          number,
          employeeId: emp.id,
          txDate: input.date,
          type: input.type,
          category,
          amount: fromPaisa(input.amount),
          method: input.method,
          accountId: money.id,
          description: input.description,
          notes: input.notes || null,
          idempotencyKey: key,
          createdBy: actor.userId,
        });
        const counter = COUNTER_ACCOUNT[input.type];
        const memo = `${TYPE_LABELS[input.type]} ${number} — ${emp.fullName}`;
        await this.ledger.post(tx, actor, {
          entryDate: input.date,
          sourceType: "EMPLOYEE_TX",
          sourceId: id,
          memo,
          lines:
            category === "REPAYMENT"
              ? [
                  { accountId: money.id, debit: input.amount, credit: 0 },
                  { accountCode: counter, debit: 0, credit: input.amount },
                ]
              : [
                  { accountCode: counter, debit: input.amount, credit: 0 },
                  { accountId: money.id, debit: 0, credit: input.amount },
                ],
        });
        await this.audit.log(tx, actor, "EMPLOYEE_TX_RECORDED", "employee_transaction", id, {
          number,
          employeeId: emp.id,
          date: input.date,
          type: input.type,
          category,
          amount: fromPaisa(input.amount),
          method: input.method,
          accountId: money.id,
          description: input.description,
          signed: !!input.signature,
        });
        if (input.signature) await this.saveSignature(tx, actor, id, input.signature, sigHash!, null);
        return { transaction: { id, number, date: input.date, type: input.type, category, amount: fromPaisa(input.amount), signed: !!input.signature } };
      }),
    );
  }

  private async saveSignature(tx: Tx, actor: Actor, transactionId: string, image: string, sha256: string, replaceReason: string | null) {
    const sid = uuidv7();
    await tx.insert(employeeSignatures).values({ id: sid, transactionId, image, sha256, replaceReason, createdBy: actor.userId });
    await this.audit.log(tx, actor, replaceReason ? "EMPLOYEE_SIGNATURE_REPLACED" : "EMPLOYEE_SIGNATURE_ADDED", "employee_transaction", transactionId, { signatureId: sid, sha256, reason: replaceReason });
  }

  /** Adds the employee's signature; replacing one needs a reason, and the old one is kept. */
  async sign(actor: Actor, id: string, body: unknown) {
    const input = parse(signSchema, body);
    const hash = checkSignature(input.image);
    await this.db.transaction(async (tx) => {
      const [t] = await tx.select().from(employeeTransactions).where(eq(employeeTransactions.id, id)).for("update");
      if (!t) throw notFound("Transaction");
      if (t.status !== "POSTED") throw new AppError(409, "REVERSED", "This transaction is reversed; it can't be signed");
      const [existing] = await tx.select({ id: employeeSignatures.id }).from(employeeSignatures).where(eq(employeeSignatures.transactionId, id)).limit(1);
      if (existing && (!input.reason || input.reason.length < 3)) {
        throw new AppError(422, "REASON_REQUIRED", "This transaction is already signed. Give a reason for replacing the signature; the old one is kept.");
      }
      await this.saveSignature(tx, actor, id, input.image, hash, existing ? input.reason! : null);
    });
    return this.getTransaction(id);
  }

  async reverse(actor: Actor, id: string, body: unknown) {
    const input = parse(reverseSchema, body);
    await this.db.transaction(async (tx) => {
      const [t0] = await tx.select().from(employeeTransactions).where(eq(employeeTransactions.id, id));
      if (!t0) throw notFound("Transaction");
      await tx.select().from(employees).where(eq(employees.id, t0.employeeId)).for("update");
      const [t] = await tx.select().from(employeeTransactions).where(eq(employeeTransactions.id, id)).for("update");
      if (!t || t.status !== "POSTED") throw new AppError(409, "ALREADY_REVERSED", "This transaction is already reversed");
      if (t.category === "RECOVERABLE") {
        const [tot] = (await tx.execute<Totals>(totalsSql(sql`${t.employeeId}::uuid`))).rows;
        if (toPaisa(tot!.outstanding) < toPaisa(t.amount)) {
          throw new AppError(409, "REPAID_ALREADY", "Part of this advance has already been repaid, so reversing it would leave a negative balance. Reverse the repayment first.");
        }
      }
      await tx.update(employeeTransactions).set({ status: "REVERSED", reverseReason: input.reason, reversedAt: new Date(), reversedBy: actor.userId }).where(eq(employeeTransactions.id, id));
      await this.ledger.reverse(tx, actor, "EMPLOYEE_TX", id, input.date ?? t.txDate, `${t.number} reversed — ${input.reason}`);
      await this.audit.log(tx, actor, "EMPLOYEE_TX_REVERSED", "employee_transaction", id, { reason: input.reason }, { status: "POSTED" });
    });
    return this.getTransaction(id);
  }

  // ── Dashboard and reports ──

  async summary() {
    const [totals] = (
      await this.db.execute<Record<string, string | number>>(sql`
        select
          coalesce(sum(amount) filter (where category = 'RECOVERABLE'), 0)::numeric(18,2)::text as advances,
          coalesce(sum(amount) filter (where category = 'REPAYMENT'), 0)::numeric(18,2)::text as repayments,
          (coalesce(sum(amount) filter (where category = 'RECOVERABLE'), 0) - coalesce(sum(amount) filter (where category = 'REPAYMENT'), 0))::numeric(18,2)::text as outstanding,
          coalesce(sum(amount) filter (where type = 'EIDI'), 0)::numeric(18,2)::text as eidi,
          coalesce(sum(amount) filter (where type = 'BONUS'), 0)::numeric(18,2)::text as bonus,
          coalesce(sum(amount) filter (where type in ('GIFT','OTHER_ASSISTANCE')), 0)::numeric(18,2)::text as other
        from employee_transactions where status = 'POSTED'`)
    ).rows;
    const [counts] = (
      await this.db.execute<{ active: number; inactive: number; unsigned: number }>(sql`
        select (select count(*)::int from employees where status = 'ACTIVE') as active,
               (select count(*)::int from employees where status = 'INACTIVE') as inactive,
               (select count(*)::int from employee_transactions x where x.status = 'POSTED'
                  and not exists (select 1 from employee_signatures s where s.transaction_id = x.id)) as unsigned`)
    ).rows;
    const { employees: all } = await this.list({});
    const owing = all.filter((e) => toPaisa(e.outstanding as string) > 0).sort((a, b) => toPaisa(b.outstanding as string) - toPaisa(a.outstanding as string));
    const { transactions: recent } = await this.listTransactions({ limit: 10 });
    return { totals, counts, owing, recent };
  }

  /** Month by month for one year: what was given and returned, by kind. */
  async report(query: unknown) {
    const q = parse(reportSchema, query);
    const year = q.year ?? Number((await todayPK(this.db)).slice(0, 4));
    const months = (
      await this.db.execute<Record<string, string | number>>(sql`
        select m::int as month,
          coalesce(sum(t.amount) filter (where t.category = 'RECOVERABLE'), 0)::numeric(18,2)::text as advances,
          coalesce(sum(t.amount) filter (where t.category = 'REPAYMENT'), 0)::numeric(18,2)::text as repayments,
          coalesce(sum(t.amount) filter (where t.type = 'EIDI'), 0)::numeric(18,2)::text as eidi,
          coalesce(sum(t.amount) filter (where t.type = 'BONUS'), 0)::numeric(18,2)::text as bonus,
          coalesce(sum(t.amount) filter (where t.type in ('GIFT','OTHER_ASSISTANCE')), 0)::numeric(18,2)::text as other,
          count(t.id)::int as count
        from generate_series(1, 12) m
        left join employee_transactions t on t.status = 'POSTED' and extract(year from t.tx_date) = ${year} and extract(month from t.tx_date) = m
        group by m order by m`)
    ).rows;
    const years = (
      await this.db.execute<{ year: number }>(sql`select distinct extract(year from tx_date)::int as year from employee_transactions order by 1 desc`)
    ).rows.map((r) => r.year);
    return { year, months, years };
  }
}

@Controller("employees")
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @RequirePermission("employees.view")
  @Get()
  list(@Query() query: unknown) {
    return this.employees.list(query);
  }

  @RequirePermission("employees.view")
  @Get("summary")
  summary() {
    return this.employees.summary();
  }

  @RequirePermission("employees.view")
  @Get("report")
  report(@Query() query: unknown) {
    return this.employees.report(query);
  }

  @RequirePermission("employees.manage")
  @Post()
  create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.employees.create(actorOf(req), body);
  }

  @RequirePermission("employees.view")
  @Get(":id")
  get(@Param("id") id: string) {
    return this.employees.profile(parse(uuidSchema, id));
  }

  @RequirePermission("employees.manage")
  @Patch(":id")
  update(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.employees.update(actorOf(req), parse(uuidSchema, id), body);
  }
}

@Controller("employee-transactions")
export class EmployeeTransactionsController {
  constructor(private readonly employees: EmployeesService) {}

  @RequirePermission("employees.view")
  @Get()
  list(@Query() query: unknown) {
    return this.employees.listTransactions(query);
  }

  @RequirePermission("employees.pay")
  @Post()
  create(@Body() body: unknown, @Headers("idempotency-key") key: string | undefined, @Req() req: AuthedRequest) {
    return this.employees.createTransaction(actorOf(req), requireIdempotencyKey(key), body);
  }

  @RequirePermission("employees.view")
  @Get(":id")
  get(@Param("id") id: string) {
    return this.employees.getTransaction(parse(uuidSchema, id));
  }

  @RequirePermission("employees.pay")
  @Post(":id/signature")
  @HttpCode(200)
  sign(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.employees.sign(actorOf(req), parse(uuidSchema, id), body);
  }

  @RequirePermission("employees.reverse")
  @Post(":id/reverse")
  @HttpCode(200)
  reverse(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.employees.reverse(actorOf(req), parse(uuidSchema, id), body);
  }
}

// Kept for other modules that label employee transactions (e.g. the day book).
export { TYPE_LABELS as EMPLOYEE_TX_LABELS };
