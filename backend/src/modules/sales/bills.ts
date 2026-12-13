import { Body, Controller, Get, Headers, Injectable, Param, Post, Query, Req } from "@nestjs/common";
import { and, asc, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db, type Tx } from "../../platform/database/database.module.js";
import { parties, paymentAllocations, payments, salesInvoiceLines, salesInvoices } from "../../platform/database/schema/index.js";
import { AppError, notFound, parse } from "../../platform/http/errors.js";
import { fromPaisa, lineAmountPaisa, toPaisa } from "../../platform/http/money.js";
import { actorOf, RequirePermission, type AuthedRequest } from "../../platform/iam/auth.js";
import { AuditService, IdempotencyService, NumberingService, type Actor } from "../../platform/platform-services.js";
import { uuidv7 } from "../../platform/uuid.js";
import { ACCOUNT, LedgerService } from "../ledger/ledger.js";
import { isoDateSchema, moneyInputSchema, uuidSchema } from "../parties/customers.js";
import { lockCustomer, METHODS, PaymentsService, requireIdempotencyKey } from "../payments/payments.js";

const WALK_IN_ID = "00000000-0000-7000-8000-000000010000";

const decimal = (places: number) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .refine((v) => new RegExp(`^\\d+(\\.\\d{1,${places}})?$`).test(v), `Use a positive number with at most ${places} decimals`);

/**
 * One bill-book line. Quantity and rate are optional because some lines are a lump sum.
 * When both are given, the amount is calculated (and must match if also sent).
 */
const lineSchema = z
  .object({
    description: z.string().trim().min(1, "Describe the item").max(300),
    qty: decimal(4).optional(),
    unit: z.string().trim().max(20).optional(),
    rate: decimal(6).optional(),
    amount: moneyInputSchema.optional(),
  })
  .superRefine((l, ctx) => {
    const hasQtyRate = l.qty !== undefined && l.rate !== undefined;
    if (!hasQtyRate && l.amount === undefined) ctx.addIssue({ code: "custom", message: "Enter quantity and rate, or an amount", path: ["amount"] });
    if ((l.qty === undefined) !== (l.rate === undefined) && l.amount === undefined) ctx.addIssue({ code: "custom", message: "Enter both quantity and rate", path: ["rate"] });
    if (l.qty !== undefined && Number(l.qty) <= 0) ctx.addIssue({ code: "custom", message: "Quantity must be more than zero", path: ["qty"] });
    if (hasQtyRate && l.amount !== undefined && lineAmountPaisa(l.qty!, l.rate!) !== l.amount) {
      ctx.addIssue({ code: "custom", message: `Amount should be ${fromPaisa(lineAmountPaisa(l.qty!, l.rate!))} (quantity × rate)`, path: ["amount"] });
    }
  });

const paidNowSchema = z.object({
  method: z.enum(METHODS),
  accountId: uuidSchema,
  amount: moneyInputSchema.refine((p) => p > 0, "Amount must be more than zero"),
  externalRef: z.string().trim().max(100).optional(),
});

const createSchema = z.object({
  /** Omit for a walk-in bill */
  customerId: uuidSchema.optional(),
  /** Name written on a walk-in bill */
  walkInName: z.string().trim().max(150).optional(),
  date: isoDateSchema,
  bookRef: z.string().trim().min(1).max(40).optional(),
  lines: z.array(lineSchema).min(1, "Add at least one line").max(100),
  discount: moneyInputSchema.optional(),
  charges: moneyInputSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  /** Money received with the bill. One entry per method (e.g. part cash, part bank). */
  paidNow: z.array(paidNowSchema).max(5).optional(),
});

const cancelSchema = z.object({ reason: z.string().trim().min(3, "Give a reason").max(300) });

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  customerId: uuidSchema.optional(),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
  status: z.enum(["PAID", "PARTIAL", "PENDING", "CANCELLED"]).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

@Injectable()
export class BillsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly numbering: NumberingService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly paymentsService: PaymentsService,
  ) {}

  /**
   * Records a bill from the bill book: bill + lines + ledger entry (+ the payment taken
   * with it), in one transaction. The bill total never changes afterwards.
   */
  async create(actor: Actor, key: string, body: unknown) {
    const input = parse(createSchema, body);
    return this.db.transaction((tx) =>
      this.idempotency.run(tx, { key, userId: actor.userId, endpoint: "POST /bills", body, status: 201 }, async () => {
        const customerId = input.customerId ?? WALK_IN_ID;
        const customer = await lockCustomer(tx, customerId);
        if (!customer.isActive) throw new AppError(409, "CUSTOMER_INACTIVE", "This customer is marked inactive");

        const lines = input.lines.map((l, i) => {
          const amount = l.qty !== undefined && l.rate !== undefined ? lineAmountPaisa(l.qty, l.rate) : l.amount!;
          return { ...l, lineNo: i + 1, amount };
        });
        const subtotal = lines.reduce((s, l) => s + l.amount, 0);
        const discount = input.discount ?? 0;
        const charges = input.charges ?? 0;
        const grand = subtotal - discount + charges;
        if (discount > subtotal) throw new AppError(422, "DISCOUNT_TOO_LARGE", "The discount is more than the bill");
        if (grand <= 0) throw new AppError(422, "BILL_EMPTY", "The bill total must be more than zero");
        const paidNow = (input.paidNow ?? []).reduce((s, p) => s + p.amount, 0);
        if (paidNow > grand) throw new AppError(422, "PAID_MORE_THAN_BILL", "The amount paid now is more than the bill. Record the extra as a separate payment on the customer's khata.");
        if (customer.isWalkIn && paidNow !== grand) throw new AppError(422, "WALK_IN_MUST_PAY", "A walk-in customer has no khata, so the bill must be paid in full. Choose or add the customer to leave a balance.");

        const id = uuidv7();
        const number = await this.numbering.next(tx, "SALES_INVOICE", "SI", Number(input.date.slice(0, 4)), 6);
        const name = customer.isWalkIn ? input.walkInName || customer.name : (customer.businessName ?? customer.name);
        const [phone] = (await tx.execute<{ phone: string }>(sql`select phone from party_contacts where party_id = ${customerId} order by id limit 1`)).rows;
        await tx.insert(salesInvoices).values({
          id,
          number,
          kind: "BILL_BOOK",
          bookRef: input.bookRef ?? null,
          status: "POSTED",
          invoiceDate: input.date,
          customerId,
          customerNameSnapshot: name,
          customerPhoneSnapshot: phone?.phone ?? null,
          subtotal: fromPaisa(subtotal),
          discountTotal: fromPaisa(discount),
          chargesTotal: fromPaisa(charges),
          grandTotal: fromPaisa(grand),
          notes: input.notes || null,
          idempotencyKey: key,
          postedAt: new Date(),
          postedBy: actor.userId,
          createdBy: actor.userId,
        });
        await tx.insert(salesInvoiceLines).values(
          lines.map((l) => ({ id: uuidv7(), invoiceId: id, lineNo: l.lineNo, description: l.description, qty: l.qty ?? null, unit: l.unit || null, rate: l.rate ?? null, lineTotal: fromPaisa(l.amount) })),
        );
        // Dr customer receivable (bill total) + discount; Cr sales (lines) + other income (charges)
        await this.ledger.post(tx, actor, {
          entryDate: input.date,
          sourceType: "SALES_INVOICE",
          sourceId: id,
          memo: `Bill ${number}${input.bookRef ? ` (book no. ${input.bookRef})` : ""}`,
          lines: [
            { accountCode: ACCOUNT.RECEIVABLE, partyId: customerId, debit: grand, credit: 0 },
            { accountCode: ACCOUNT.SALES_DISCOUNTS, debit: discount, credit: 0 },
            { accountCode: ACCOUNT.SALES, debit: 0, credit: subtotal },
            { accountCode: ACCOUNT.OTHER_INCOME, debit: 0, credit: charges },
          ],
        });
        if (paidNow > 0) {
          await this.paymentsService.createInTx(tx, actor, uuidv7(), {
            customerId,
            date: input.date,
            lines: input.paidNow!,
            allocations: [{ billId: id, amount: paidNow }],
            reference: `With bill ${number}`,
            confirmDuplicate: true,
          });
        }
        await this.audit.log(tx, actor, "BILL_RECORDED", "sales_invoice", id, { number, customerId, bookRef: input.bookRef, total: fromPaisa(grand), paidNow: fromPaisa(paidNow), lines: input.lines });
        return { bill: await this.getById(tx, id) };
      }),
    );
  }

  /** Cancels a bill that has no payments against it: status change + mirror ledger entry. Nothing is deleted. */
  async cancel(actor: Actor, id: string, body: unknown) {
    const input = parse(cancelSchema, body);
    return this.db.transaction(async (tx) => {
      const [bill] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, id));
      if (!bill) throw notFound("Bill");
      await lockCustomer(tx, bill.customerId);
      const [locked] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, id)).for("update");
      if (!locked || locked.status !== "POSTED") throw new AppError(409, "NOT_CANCELLABLE", `Bill ${bill.number} is ${bill.status.toLowerCase()}`);
      const active = await tx
        .select({ number: payments.number })
        .from(paymentAllocations)
        .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
        .where(and(eq(paymentAllocations.documentId, id), eq(payments.status, "POSTED")));
      if (active.length) {
        throw new AppError(409, "BILL_HAS_PAYMENTS", `Payments ${active.map((a) => a.number).join(", ")} are allocated to this bill. Reverse them first, then cancel the bill.`, { payments: active.map((a) => a.number) });
      }
      await tx.update(salesInvoices).set({ status: "CANCELLED", cancelledAt: new Date(), cancelledBy: actor.userId, cancelReason: input.reason }).where(eq(salesInvoices.id, id));
      await this.ledger.reverse(tx, actor, "SALES_INVOICE", id, locked.invoiceDate, `Bill ${locked.number} cancelled — ${input.reason}`);
      await this.audit.log(tx, actor, "BILL_CANCELLED", "sales_invoice", id, { reason: input.reason }, { status: "POSTED" });
      return { bill: await this.getById(tx, id) };
    });
  }

  async getById(db: Db | Tx, id: string) {
    const [bill] = await db
      .select({
        id: salesInvoices.id,
        number: salesInvoices.number,
        bookRef: salesInvoices.bookRef,
        status: salesInvoices.status,
        date: salesInvoices.invoiceDate,
        customerId: salesInvoices.customerId,
        customerName: salesInvoices.customerNameSnapshot,
        customerPhone: salesInvoices.customerPhoneSnapshot,
        isWalkIn: parties.isWalkIn,
        subtotal: salesInvoices.subtotal,
        discount: salesInvoices.discountTotal,
        charges: salesInvoices.chargesTotal,
        total: salesInvoices.grandTotal,
        notes: salesInvoices.notes,
        cancelReason: salesInvoices.cancelReason,
        cancelledAt: salesInvoices.cancelledAt,
        createdAt: salesInvoices.createdAt,
        createdBy: salesInvoices.createdBy,
        paid: sql<string>`b.paid`,
        pending: sql<string>`b.outstanding`,
        paymentState: sql<string>`b.payment_state`,
      })
      .from(salesInvoices)
      .innerJoin(parties, eq(parties.id, salesInvoices.customerId))
      .innerJoin(sql`v_sales_invoice_balances b`, sql`b.id = ${salesInvoices.id}`)
      .where(eq(salesInvoices.id, id));
    if (!bill) throw notFound("Bill");
    const lines = await db
      .select({ lineNo: salesInvoiceLines.lineNo, description: salesInvoiceLines.description, qty: salesInvoiceLines.qty, unit: salesInvoiceLines.unit, rate: salesInvoiceLines.rate, amount: salesInvoiceLines.lineTotal })
      .from(salesInvoiceLines)
      .where(eq(salesInvoiceLines.invoiceId, id))
      .orderBy(asc(salesInvoiceLines.lineNo));
    const paymentRows = await db
      .select({ paymentId: payments.id, number: payments.number, date: payments.paymentDate, status: payments.status, amount: paymentAllocations.amount })
      .from(paymentAllocations)
      .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
      .where(eq(paymentAllocations.documentId, id))
      .orderBy(asc(payments.paymentDate), asc(payments.number));
    return { ...bill, lines, payments: paymentRows };
  }

  async list(query: unknown) {
    const q = parse(listSchema, query);
    const f = [];
    if (q.customerId) f.push(eq(salesInvoices.customerId, q.customerId));
    if (q.from) f.push(gte(salesInvoices.invoiceDate, q.from));
    if (q.to) f.push(lte(salesInvoices.invoiceDate, q.to));
    if (q.status) f.push(sql`b.payment_state = ${q.status}`);
    if (q.q) {
      const like = `%${q.q.replace(/[%_\\]/g, "\\$&")}%`;
      f.push(or(ilike(salesInvoices.customerNameSnapshot, like), ilike(salesInvoices.number, like), ilike(salesInvoices.bookRef, like), ilike(salesInvoices.customerPhoneSnapshot, like))!);
    }
    const rows = await this.db
      .select({
        id: salesInvoices.id,
        number: salesInvoices.number,
        bookRef: salesInvoices.bookRef,
        date: salesInvoices.invoiceDate,
        customerId: salesInvoices.customerId,
        customerName: salesInvoices.customerNameSnapshot,
        total: salesInvoices.grandTotal,
        paid: sql<string>`b.paid`,
        pending: sql<string>`b.outstanding`,
        paymentState: sql<string>`b.payment_state`,
        status: salesInvoices.status,
        isWalkIn: sql<boolean>`(select p.is_walk_in from parties p where p.id = ${salesInvoices.customerId})`,
        totalRows: sql<number>`count(*) over ()`.mapWith(Number),
      })
      .from(salesInvoices)
      .innerJoin(sql`v_sales_invoice_balances b`, sql`b.id = ${salesInvoices.id}`)
      .where(f.length ? and(...f) : undefined)
      .orderBy(desc(salesInvoices.invoiceDate), desc(salesInvoices.number))
      .limit(q.limit)
      .offset(q.offset);
    return { bills: rows.map(({ totalRows: _t, ...r }) => r), total: rows[0]?.totalRows ?? 0 };
  }
}

@Controller("bills")
export class BillsController {
  constructor(private readonly bills: BillsService, @InjectDb() private readonly db: Db) {}

  @RequirePermission("bills.view")
  @Get()
  list(@Query() query: unknown) {
    return this.bills.list(query);
  }

  @RequirePermission("bills.create")
  @Post()
  create(@Body() body: unknown, @Headers("idempotency-key") key: string | undefined, @Req() req: AuthedRequest) {
    return this.bills.create(actorOf(req), requireIdempotencyKey(key), body);
  }

  @RequirePermission("bills.view")
  @Get(":id")
  async get(@Param("id") id: string) {
    return { bill: await this.bills.getById(this.db, parse(uuidSchema, id)) };
  }

  @RequirePermission("bills.cancel")
  @Post(":id/cancel")
  cancel(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.bills.cancel(actorOf(req), parse(uuidSchema, id), body);
  }
}

export { toPaisa };
