import { Body, Controller, Get, Headers, Injectable, Param, Post, Query, Req } from "@nestjs/common";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db, type Tx } from "../../platform/database/database.module.js";
import { accounts, parties, paymentAllocations, paymentLines, payments, salesInvoices } from "../../platform/database/schema/index.js";
import { AppError, notFound, parse } from "../../platform/http/errors.js";
import { fromPaisa, toPaisa } from "../../platform/http/money.js";
import { actorOf, RequirePermission, type AuthedRequest } from "../../platform/iam/auth.js";
import { AuditService, IdempotencyService, NumberingService, type Actor } from "../../platform/platform-services.js";
import { uuidv7 } from "../../platform/uuid.js";
import { ACCOUNT, LedgerService } from "../ledger/ledger.js";
import { isoDateSchema, moneyInputSchema, uuidSchema } from "../parties/customers.js";

export const METHODS = ["CASH", "BANK_TRANSFER", "CHEQUE", "RAAST", "JAZZCASH", "EASYPAISA", "CARD"] as const;
export type Method = (typeof METHODS)[number];

/** Which kind of money account each method may land in, so cash figures never include bank money. */
export const METHOD_ACCOUNT_KINDS: Record<Method, Array<"CASH" | "BANK" | "WALLET">> = {
  CASH: ["CASH"],
  BANK_TRANSFER: ["BANK"],
  CHEQUE: ["BANK"],
  RAAST: ["BANK"],
  CARD: ["BANK"],
  JAZZCASH: ["WALLET", "BANK"],
  EASYPAISA: ["WALLET", "BANK"],
};

const lineSchema = z.object({
  method: z.enum(METHODS),
  accountId: uuidSchema,
  amount: moneyInputSchema.refine((p) => p > 0, "Amount must be more than zero"),
  externalRef: z.string().trim().max(100).optional(),
});

const allocationSchema = z.object({ billId: uuidSchema, amount: moneyInputSchema.refine((p) => p > 0, "Amount must be more than zero") });

/** "auto" = oldest pending bills first; a list = exactly these bills; "none" = keep it all as an advance. */
const allocationModeSchema = z.union([z.literal("auto"), z.literal("none"), z.array(allocationSchema).min(1).max(200)]).default("auto");

const createSchema = z.object({
  customerId: uuidSchema,
  date: isoDateSchema,
  lines: z.array(lineSchema).min(1).max(5),
  allocations: allocationModeSchema,
  reference: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
  /** Set after the user has seen the "possible duplicate" warning and still wants to save */
  confirmDuplicate: z.boolean().optional(),
});

const allocateSchema = z.object({ allocations: z.union([z.literal("auto"), z.array(allocationSchema).min(1).max(200)]) });
const reverseSchema = z.object({ reason: z.string().trim().min(3, "Give a reason").max(300), date: isoDateSchema.optional() });
const listSchema = z.object({
  customerId: uuidSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  method: z.enum(METHODS).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export interface NewPaymentInput {
  customerId: string;
  date: string;
  lines: Array<{ method: Method; accountId: string; amount: number; externalRef?: string }>;
  allocations: "auto" | "none" | Array<{ billId: string; amount: number }>;
  reference?: string;
  notes?: string;
  confirmDuplicate?: boolean;
}

/** Locks the customer row so payments and bills for one customer are applied one at a time. */
export async function lockCustomer(tx: Tx, customerId: string) {
  const [c] = await tx.select().from(parties).where(eq(parties.id, customerId)).for("update");
  if (!c) throw notFound("Customer");
  return c;
}

/** Posted bills of a customer that still have something pending, oldest first. */
async function pendingBills(tx: Tx, customerId: string) {
  const r = await tx.execute<{ id: string; number: string; invoice_date: string; outstanding: string }>(sql`
    select si.id, si.number, si.invoice_date, b.outstanding
    from sales_invoices si join v_sales_invoice_balances b on b.id = si.id
    where si.customer_id = ${customerId} and si.status = 'POSTED' and b.outstanding > 0
    order by si.invoice_date, si.number`);
  return r.rows.map((x) => ({ id: x.id, number: x.number, date: x.invoice_date, outstanding: toPaisa(x.outstanding) }));
}

@Injectable()
export class PaymentsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly numbering: NumberingService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async create(actor: Actor, key: string, body: unknown) {
    const input = parse(createSchema, body);
    return this.db.transaction((tx) =>
      this.idempotency.run(tx, { key, userId: actor.userId, endpoint: "POST /payments", body, status: 201 }, async () => {
        const id = await this.createInTx(tx, actor, key, input);
        return { payment: await this.getById(tx, id) };
      }),
    );
  }

  /**
   * Records one receipt from a customer: payment + lines + allocations + ledger entry,
   * all in the caller's transaction. Also used by bills for "paid now".
   */
  async createInTx(tx: Tx, actor: Actor, key: string, input: NewPaymentInput): Promise<string> {
    const customer = await lockCustomer(tx, input.customerId);
    if (!customer.isActive) throw new AppError(409, "CUSTOMER_INACTIVE", "This customer is marked inactive");
    const total = input.lines.reduce((s, l) => s + l.amount, 0);

    // Money accounts must exist, accept postings, and match the payment method.
    const accIds = [...new Set(input.lines.map((l) => l.accountId))];
    const accRows = await tx.select().from(accounts).where(inArray(accounts.id, accIds));
    for (const l of input.lines) {
      const a = accRows.find((r) => r.id === l.accountId);
      if (!a || !a.moneyKind || !a.isActive || !a.isPostable) throw new AppError(422, "INVALID_ACCOUNT", "Choose a cash, bank or wallet account");
      if (!METHOD_ACCOUNT_KINDS[l.method].includes(a.moneyKind as "CASH")) {
        throw new AppError(422, "METHOD_ACCOUNT_MISMATCH", `${l.method.replace("_", " ").toLowerCase()} can't go into ${a.name}`);
      }
    }

    if (!input.confirmDuplicate) {
      const dup = await tx
        .select({ number: payments.number })
        .from(payments)
        .where(and(eq(payments.partyId, input.customerId), eq(payments.paymentDate, input.date), eq(payments.totalAmount, fromPaisa(total)), eq(payments.status, "POSTED")));
      if (dup.length) {
        throw new AppError(409, "POSSIBLE_DUPLICATE", `A payment of Rs ${fromPaisa(total)} from this customer is already recorded on this date (${dup.map((d) => d.number).join(", ")}). Save again to confirm it is a separate payment.`, { existing: dup.map((d) => d.number) });
      }
    }

    const id = uuidv7();
    const number = await this.numbering.next(tx, "RECEIPT", "RV", Number(input.date.slice(0, 4)), 6);
    await tx.insert(payments).values({
      id,
      number,
      direction: "RECEIPT",
      partyId: input.customerId,
      paymentDate: input.date,
      totalAmount: fromPaisa(total),
      reference: input.reference || null,
      notes: input.notes || null,
      idempotencyKey: key,
      createdBy: actor.userId,
    });
    await tx.insert(paymentLines).values(input.lines.map((l) => ({ id: uuidv7(), paymentId: id, method: l.method, accountId: l.accountId, amount: fromPaisa(l.amount), externalRef: l.externalRef || null })));
    await this.ledger.post(tx, actor, {
      entryDate: input.date,
      sourceType: "PAYMENT",
      sourceId: id,
      memo: `Payment received ${number}${input.reference ? ` — ${input.reference}` : ""}`,
      lines: [
        ...input.lines.map((l) => ({ accountId: l.accountId, debit: l.amount, credit: 0 })),
        { accountCode: ACCOUNT.RECEIVABLE, partyId: input.customerId, debit: 0, credit: total },
      ],
    });
    const allocated = input.allocations === "none" ? [] : await this.allocate(tx, actor, id, input.customerId, total, input.allocations);
    await this.audit.log(tx, actor, "PAYMENT_RECEIVED", "payment", id, { number, customerId: input.customerId, total: fromPaisa(total), lines: input.lines.map((l) => ({ ...l, amount: fromPaisa(l.amount) })), allocations: allocated.map((a) => ({ ...a, amount: fromPaisa(a.amount) })) });
    return id;
  }

  /**
   * Applies up to `available` paisa of a payment to bills. Explicit allocations must
   * name this customer's posted bills and may not exceed what is pending on each.
   * The database re-checks all of this at commit (0001_integrity_rules.sql).
   */
  private async allocate(tx: Tx, actor: Actor, paymentId: string, customerId: string, available: number, mode: "auto" | Array<{ billId: string; amount: number }>) {
    const open = await pendingBills(tx, customerId);
    let plan: Array<{ billId: string; amount: number }>;
    if (mode === "auto") {
      plan = [];
      let left = available;
      for (const b of open) {
        if (left <= 0) break;
        const amount = Math.min(left, b.outstanding);
        plan.push({ billId: b.id, amount });
        left -= amount;
      }
    } else {
      const merged = new Map<string, number>();
      for (const a of mode) merged.set(a.billId, (merged.get(a.billId) ?? 0) + a.amount);
      plan = [...merged].map(([billId, amount]) => ({ billId, amount }));
      const sum = plan.reduce((s, a) => s + a.amount, 0);
      if (sum > available) throw new AppError(422, "OVER_ALLOCATED", `Allocations add up to Rs ${fromPaisa(sum)}, more than the Rs ${fromPaisa(available)} available`);
      for (const a of plan) {
        const bill = open.find((b) => b.id === a.billId);
        if (!bill) throw new AppError(422, "BILL_NOT_PENDING", "One of the chosen bills is not a pending bill of this customer");
        if (a.amount > bill.outstanding) throw new AppError(422, "BILL_OVERPAID", `Bill ${bill.number} has only Rs ${fromPaisa(bill.outstanding)} pending`);
      }
    }
    if (plan.length) {
      await tx.insert(paymentAllocations).values(plan.map((a) => ({ id: uuidv7(), paymentId, documentType: "SALES_INVOICE", documentId: a.billId, amount: fromPaisa(a.amount), createdBy: actor.userId })));
    }
    return plan;
  }

  /** Applies the unallocated part (advance) of an earlier payment to bills. */
  async allocateLater(actor: Actor, paymentId: string, body: unknown) {
    const input = parse(allocateSchema, body);
    return this.db.transaction(async (tx) => {
      const [p] = await tx.select().from(payments).where(eq(payments.id, paymentId));
      if (!p) throw notFound("Payment");
      await lockCustomer(tx, p.partyId);
      if (p.status !== "POSTED") throw new AppError(409, "PAYMENT_REVERSED", "This payment was reversed");
      const [used] = await tx.select({ s: sql<string>`coalesce(sum(${paymentAllocations.amount}), 0)` }).from(paymentAllocations).where(eq(paymentAllocations.paymentId, paymentId));
      const available = toPaisa(p.totalAmount) - toPaisa(String(used?.s ?? "0"));
      if (available <= 0) throw new AppError(409, "FULLY_ALLOCATED", "This payment is already fully allocated to bills");
      const plan = await this.allocate(tx, actor, paymentId, p.partyId, available, input.allocations);
      await this.audit.log(tx, actor, "PAYMENT_ALLOCATED", "payment", paymentId, { allocations: plan.map((a) => ({ ...a, amount: fromPaisa(a.amount) })) });
      return { payment: await this.getById(tx, paymentId) };
    });
  }

  /** A payment entered by mistake is reversed, never deleted: its ledger entry is mirrored and its allocations stop counting. */
  async reverse(actor: Actor, paymentId: string, body: unknown) {
    const input = parse(reverseSchema, body);
    return this.db.transaction(async (tx) => {
      const [p] = await tx.select().from(payments).where(eq(payments.id, paymentId));
      if (!p) throw notFound("Payment");
      await lockCustomer(tx, p.partyId);
      const [locked] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update");
      if (!locked || locked.status !== "POSTED") throw new AppError(409, "ALREADY_REVERSED", "This payment is already reversed");
      await tx.update(payments).set({ status: "REVERSED" }).where(eq(payments.id, paymentId));
      await this.ledger.reverse(tx, actor, "PAYMENT", paymentId, input.date ?? locked.paymentDate, `Payment ${locked.number} reversed — ${input.reason}`);
      await this.audit.log(tx, actor, "PAYMENT_REVERSED", "payment", paymentId, { reason: input.reason }, { status: "POSTED" });
      return { payment: await this.getById(tx, paymentId) };
    });
  }

  async getById(db: Db | Tx, id: string) {
    const [p] = await db
      .select({
        id: payments.id,
        number: payments.number,
        date: payments.paymentDate,
        customerId: payments.partyId,
        customerName: sql<string>`coalesce(${parties.businessName}, ${parties.name})`,
        total: payments.totalAmount,
        status: payments.status,
        reference: payments.reference,
        notes: payments.notes,
        createdAt: payments.createdAt,
        createdBy: payments.createdBy,
      })
      .from(payments)
      .innerJoin(parties, eq(parties.id, payments.partyId))
      .where(eq(payments.id, id));
    if (!p) throw notFound("Payment");
    const lines = await db
      .select({ method: paymentLines.method, accountId: paymentLines.accountId, accountName: accounts.name, amount: paymentLines.amount, externalRef: paymentLines.externalRef })
      .from(paymentLines)
      .innerJoin(accounts, eq(accounts.id, paymentLines.accountId))
      .where(eq(paymentLines.paymentId, id));
    const allocations = await db
      .select({ billId: paymentAllocations.documentId, billNumber: salesInvoices.number, billDate: salesInvoices.invoiceDate, amount: paymentAllocations.amount, allocatedAt: paymentAllocations.createdAt })
      .from(paymentAllocations)
      .innerJoin(salesInvoices, eq(salesInvoices.id, paymentAllocations.documentId))
      .where(eq(paymentAllocations.paymentId, id))
      .orderBy(asc(salesInvoices.invoiceDate));
    const allocatedPaisa = allocations.reduce((s, a) => s + toPaisa(a.amount), 0);
    return { ...p, lines, allocations, unallocated: p.status === "POSTED" ? fromPaisa(toPaisa(p.total) - allocatedPaisa) : "0.00" };
  }

  async list(query: unknown) {
    const q = parse(listSchema, query);
    const f = [];
    if (q.customerId) f.push(eq(payments.partyId, q.customerId));
    if (q.from) f.push(gte(payments.paymentDate, q.from));
    if (q.to) f.push(lte(payments.paymentDate, q.to));
    if (q.method) f.push(sql`exists (select 1 from payment_lines pl where pl.payment_id = "payments"."id" and pl.method = ${q.method})`);
    const rows = await this.db
      .select({
        id: payments.id,
        number: payments.number,
        date: payments.paymentDate,
        customerId: payments.partyId,
        customerName: sql<string>`coalesce(${parties.businessName}, ${parties.name})`,
        total: payments.totalAmount,
        status: payments.status,
        methods: sql<string[]>`(select array_agg(distinct pl.method) from payment_lines pl where pl.payment_id = "payments"."id")`,
        reference: payments.reference,
        bills: sql<Array<{ id: string; number: string; amount: string }>>`coalesce((select json_agg(json_build_object('id', si.id, 'number', si.number, 'amount', pa.amount) order by si.invoice_date)
          from payment_allocations pa join sales_invoices si on si.id = pa.document_id where pa.payment_id = "payments"."id"), '[]'::json)`,
        unallocated: sql<string>`(${payments.totalAmount} - coalesce((select sum(pa.amount) from payment_allocations pa where pa.payment_id = "payments"."id"), 0))::numeric(18,2)`,
        totalRows: sql<number>`count(*) over ()`.mapWith(Number),
      })
      .from(payments)
      .innerJoin(parties, eq(parties.id, payments.partyId))
      .where(f.length ? and(...f) : undefined)
      .orderBy(desc(payments.paymentDate), desc(payments.number))
      .limit(q.limit)
      .offset(q.offset);
    return { payments: rows.map(({ totalRows: _t, ...r }) => r), total: rows[0]?.totalRows ?? 0 };
  }
}

export function requireIdempotencyKey(header: string | undefined): string {
  const r = uuidSchema.safeParse(header);
  if (!r.success) throw new AppError(400, "IDEMPOTENCY_KEY_REQUIRED", "Send an Idempotency-Key header (a UUID generated when the form opens)");
  return r.data;
}

@Controller("payments")
export class PaymentsController {
  constructor(private readonly payments: PaymentsService, @InjectDb() private readonly db: Db) {}

  @RequirePermission("payments.view")
  @Get()
  list(@Query() query: unknown) {
    return this.payments.list(query);
  }

  @RequirePermission("payments.create")
  @Post()
  create(@Body() body: unknown, @Headers("idempotency-key") key: string | undefined, @Req() req: AuthedRequest) {
    return this.payments.create(actorOf(req), requireIdempotencyKey(key), body);
  }

  @RequirePermission("payments.view")
  @Get(":id")
  async get(@Param("id") id: string) {
    return { payment: await this.payments.getById(this.db, parse(uuidSchema, id)) };
  }

  @RequirePermission("payments.create")
  @Post(":id/allocations")
  allocate(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.payments.allocateLater(actorOf(req), parse(uuidSchema, id), body);
  }

  @RequirePermission("payments.reverse")
  @Post(":id/reverse")
  reverse(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.payments.reverse(actorOf(req), parse(uuidSchema, id), body);
  }
}
