import { Body, Controller, Get, Headers, HttpCode, Injectable, Param, Post, Query, Req } from "@nestjs/common";
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db, type Tx } from "../../platform/database/database.module.js";
import { parties, paymentAllocations, payments, products, salesInvoiceLines, salesInvoiceRevisions, salesInvoices, users } from "../../platform/database/schema/index.js";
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
    /** The item picked from the shop's item list, if any. The description and rate are still the bill's own. */
    productId: uuidSchema.optional(),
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

/** Correcting a saved bill. The customer stays the same; everything written on the bill can change. */
const editSchema = z.object({
  /** The version the user was looking at, so two people can't overwrite each other's edit */
  revision: z.number().int().min(1),
  date: isoDateSchema,
  bookRef: z.string().trim().max(40).nullish(),
  walkInName: z.string().trim().max(150).optional(),
  lines: z.array(lineSchema).min(1, "Add at least one line").max(100),
  discount: moneyInputSchema.optional(),
  charges: moneyInputSchema.optional(),
  notes: z.string().trim().max(1000).nullish(),
  reason: z.string().trim().min(3, "Say why the bill is being changed").max(300),
});

/** Line amounts and totals, with the same checks for a new bill and an edited one. */
function billTotals(input: { lines: z.infer<typeof lineSchema>[]; discount?: number; charges?: number }) {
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
  return { lines, subtotal, discount, charges, grand };
}

/** The ledger entry of a bill: Dr customer (total) + discount; Cr sales (lines) + other income (charges). */
function billPostingLines(customerId: string, t: { subtotal: number; discount: number; charges: number; grand: number }) {
  return [
    { accountCode: ACCOUNT.RECEIVABLE, partyId: customerId, debit: t.grand, credit: 0 },
    { accountCode: ACCOUNT.SALES_DISCOUNTS, debit: t.discount, credit: 0 },
    { accountCode: ACCOUNT.SALES, debit: 0, credit: t.subtotal },
    { accountCode: ACCOUNT.OTHER_INCOME, debit: 0, credit: t.charges },
  ];
}

/** Every picked item must exist in the item list. */
async function checkProducts(tx: Tx, lines: { productId?: string }[]) {
  const ids = [...new Set(lines.map((l) => l.productId).filter((x): x is string => !!x))];
  if (!ids.length) return;
  const found = await tx.select({ id: products.id }).from(products).where(inArray(products.id, ids));
  if (found.length !== ids.length) throw new AppError(422, "UNKNOWN_ITEM", "One of the picked items is no longer in the item list. Pick it again or type the item.");
}

/** Which journal entry currently carries a bill's amounts. */
const activePurpose = (revision: number) => (revision === 1 ? "MAIN" : `EDIT${revision}`);

const namesSchema = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/** Same name typed differently ("huzaifa ", "Huzaifa") is one person. */
const sameName = (col: ReturnType<typeof sql>) => sql`regexp_replace(lower(btrim(${col})), '[[:space:]]+', ' ', 'g')`;

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  customerId: uuidSchema.optional(),
  /** Walk-in bills under this typed name (case and extra spaces ignored), e.g. every bill written to "Huzaifa". */
  name: z.string().trim().min(1).max(150).optional(),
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

        const totals = billTotals(input);
        const { lines, subtotal, discount, charges, grand } = totals;
        await checkProducts(tx, lines);
        const paidNow = (input.paidNow ?? []).reduce((s, p) => s + p.amount, 0);
        if (paidNow > grand) throw new AppError(422, "PAID_MORE_THAN_BILL", "The amount paid now is more than the bill. Record the extra as a separate payment on the customer's khata.");
        if (customer.isWalkIn && paidNow !== grand) throw new AppError(422, "WALK_IN_MUST_PAY", "A walk-in customer has no khata, so the bill must be paid in full. Choose or add the customer to leave a balance.");

        const id = uuidv7();
        // Bill numbers read like 26-0001: two-digit year, then a running number that restarts each year.
        const number = await this.numbering.next(tx, "SALES_INVOICE", "SI", Number(input.date.slice(0, 4)), 4, "short-year");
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
          lines.map((l) => ({ id: uuidv7(), invoiceId: id, lineNo: l.lineNo, productId: l.productId ?? null, description: l.description, qty: l.qty ?? null, unit: l.unit || null, rate: l.rate ?? null, lineTotal: fromPaisa(l.amount) })),
        );
        // Dr customer receivable (bill total) + discount; Cr sales (lines) + other income (charges)
        await this.ledger.post(tx, actor, {
          entryDate: input.date,
          sourceType: "SALES_INVOICE",
          sourceId: id,
          memo: `Bill ${number}${input.bookRef ? ` (book no. ${input.bookRef})` : ""}`,
          lines: billPostingLines(customerId, totals),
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
      await this.ledger.reverse(tx, actor, "SALES_INVOICE", id, locked.invoiceDate, `Bill ${locked.number} cancelled — ${input.reason}`, { of: activePurpose(locked.revision) });
      await this.audit.log(tx, actor, "BILL_CANCELLED", "sales_invoice", id, { reason: input.reason }, { status: "POSTED" });
      return { bill: await this.getById(tx, id) };
    });
  }

  /**
   * Corrects a saved bill. Nothing is overwritten without a trace: the old version is kept
   * in sales_invoice_revisions, its lines stay under the old revision number, and the
   * ledger takes the old amounts out (on the old date) and posts the new ones (on the new
   * date). Payments already on the bill stay on it, so the total can't drop below them.
   */
  async edit(actor: Actor, id: string, body: unknown) {
    const input = parse(editSchema, body);
    return this.db.transaction(async (tx) => {
      const [bill] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, id));
      if (!bill) throw notFound("Bill");
      const customer = await lockCustomer(tx, bill.customerId);
      const [locked] = await tx.select().from(salesInvoices).where(eq(salesInvoices.id, id)).for("update");
      if (!locked || locked.status !== "POSTED") throw new AppError(409, "NOT_EDITABLE", `Bill ${bill.number} is ${bill.status.toLowerCase()} and can't be edited`);
      if (input.revision !== locked.revision) {
        throw new AppError(409, "EDIT_CONFLICT", "Someone else changed this bill while you were editing. Reload it and make your change again.");
      }
      const totals = billTotals(input);
      await checkProducts(tx, totals.lines);
      const [paidRow] = (
        await tx.execute<{ paid: string }>(sql`select coalesce(sum(pa.amount), 0)::numeric(18,2) as paid from payment_allocations pa join payments p on p.id = pa.payment_id
          where pa.document_type = 'SALES_INVOICE' and pa.document_id = ${id} and p.status = 'POSTED'`)
      ).rows;
      const paid = toPaisa(paidRow?.paid ?? "0");
      if (totals.grand < paid) {
        throw new AppError(422, "BILL_TOTAL_BELOW_PAID", `Rs ${fromPaisa(paid)} is already paid on this bill, so its total can't be less than that. Reverse or move the payment first.`, { paid: fromPaisa(paid) });
      }
      if (customer.isWalkIn && totals.grand !== paid) {
        throw new AppError(422, "WALK_IN_MUST_PAY", `A walk-in bill must stay fully paid (Rs ${fromPaisa(paid)} was paid). To change the amount, put the bill on a customer's khata instead: cancel and re-enter it.`);
      }

      const before = await this.getById(tx, id);
      const name = customer.isWalkIn ? input.walkInName || customer.name : locked.customerNameSnapshot;
      const bookRef = input.bookRef ? input.bookRef : null;
      const notes = input.notes ? input.notes : null;
      const after = {
        date: input.date,
        bookRef,
        customerName: name,
        notes,
        subtotal: fromPaisa(totals.subtotal),
        discount: fromPaisa(totals.discount),
        charges: fromPaisa(totals.charges),
        total: fromPaisa(totals.grand),
        lines: totals.lines.map((l) => ({ lineNo: l.lineNo, description: l.description, qty: l.qty ?? null, unit: l.unit || null, rate: l.rate ?? null, amount: fromPaisa(l.amount) })),
      };
      const pick = (b: typeof after) => JSON.stringify([b.date, b.bookRef, b.customerName, b.notes, b.subtotal, b.discount, b.charges, b.total, b.lines.map((l) => [l.description, l.qty === null ? null : Number(l.qty), l.unit, l.rate === null ? null : Number(l.rate), l.amount])]);
      const beforeShape = {
        date: before.date,
        bookRef: before.bookRef,
        customerName: before.customerName,
        notes: before.notes,
        subtotal: before.subtotal,
        discount: before.discount,
        charges: before.charges,
        total: before.total,
        lines: before.lines,
      };
      if (pick(beforeShape) === pick(after)) throw new AppError(422, "NO_CHANGES", "Nothing was changed on the bill");

      const revision = locked.revision + 1;
      const now = new Date();
      await tx.insert(salesInvoiceRevisions).values({ id: uuidv7(), invoiceId: id, revision, reason: input.reason, before: beforeShape, after, editedAt: now, editedBy: actor.userId });
      await tx
        .update(salesInvoices)
        .set({
          invoiceDate: input.date,
          bookRef,
          customerNameSnapshot: name,
          subtotal: fromPaisa(totals.subtotal),
          discountTotal: fromPaisa(totals.discount),
          chargesTotal: fromPaisa(totals.charges),
          grandTotal: fromPaisa(totals.grand),
          notes,
          revision,
          editedAt: now,
          editedBy: actor.userId,
        })
        .where(eq(salesInvoices.id, id));
      await tx.insert(salesInvoiceLines).values(
        totals.lines.map((l) => ({ id: uuidv7(), invoiceId: id, revision, lineNo: l.lineNo, productId: l.productId ?? null, description: l.description, qty: l.qty ?? null, unit: l.unit || null, rate: l.rate ?? null, lineTotal: fromPaisa(l.amount) })),
      );
      await this.ledger.reverse(tx, actor, "SALES_INVOICE", id, locked.invoiceDate, `Bill ${locked.number} edited — previous amount taken out (${input.reason})`, {
        of: activePurpose(locked.revision),
        as: `EDIT${revision}_REVERSAL`,
      });
      await this.ledger.post(tx, actor, {
        entryDate: input.date,
        sourceType: "SALES_INVOICE",
        sourceId: id,
        purpose: activePurpose(revision),
        memo: `Bill ${locked.number} edited — corrected amount${bookRef ? ` (book no. ${bookRef})` : ""}`,
        lines: billPostingLines(locked.customerId, totals),
      });
      await this.audit.log(tx, actor, "BILL_EDITED", "sales_invoice", id, { revision, reason: input.reason, ...after }, { revision: locked.revision, total: before.total, date: before.date });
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
        revision: salesInvoices.revision,
        editedAt: salesInvoices.editedAt,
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
      .select({ lineNo: salesInvoiceLines.lineNo, productId: salesInvoiceLines.productId, description: salesInvoiceLines.description, qty: salesInvoiceLines.qty, unit: salesInvoiceLines.unit, rate: salesInvoiceLines.rate, amount: salesInvoiceLines.lineTotal })
      .from(salesInvoiceLines)
      .where(and(eq(salesInvoiceLines.invoiceId, id), eq(salesInvoiceLines.revision, bill.revision)))
      .orderBy(asc(salesInvoiceLines.lineNo));
    const paymentRows = await db
      .select({ paymentId: payments.id, number: payments.number, date: payments.paymentDate, status: payments.status, amount: paymentAllocations.amount })
      .from(paymentAllocations)
      .innerJoin(payments, eq(payments.id, paymentAllocations.paymentId))
      .where(eq(paymentAllocations.documentId, id))
      .orderBy(asc(payments.paymentDate), asc(payments.number));
    const history = await db
      .select({ revision: salesInvoiceRevisions.revision, reason: salesInvoiceRevisions.reason, editedAt: salesInvoiceRevisions.editedAt, editedBy: users.fullName, before: salesInvoiceRevisions.before, after: salesInvoiceRevisions.after })
      .from(salesInvoiceRevisions)
      .innerJoin(users, eq(users.id, salesInvoiceRevisions.editedBy))
      .where(eq(salesInvoiceRevisions.invoiceId, id))
      .orderBy(desc(salesInvoiceRevisions.revision));
    return { ...bill, lines, payments: paymentRows, history };
  }

  /**
   * Everyone who has a bill: khata customers (one entry each) and walk-in names typed on bills
   * (all bills under the same name combined). Read-only; used by the Bills page's customer picker.
   */
  async names(query: unknown) {
    const q = parse(namesSchema, query);
    const like = q.q ? `%${q.q.replace(/[%_\\]/g, "\\$&")}%` : null;
    const rows = await this.db.execute<{ customer_id: string | null; is_walk_in: boolean; name: string; bills: string; last_date: string }>(sql`
      select case when p.is_walk_in then null else si.customer_id end as customer_id,
             p.is_walk_in,
             (array_agg(si.customer_name_snapshot order by si.invoice_date desc, si.number desc))[1] as name,
             count(*) as bills,
             max(si.invoice_date)::text as last_date
        from sales_invoices si
        join parties p on p.id = si.customer_id
       where si.status <> 'DRAFT'
         ${like ? sql`and (si.customer_name_snapshot ilike ${like} or si.customer_phone_snapshot ilike ${like})` : sql``}
       group by p.is_walk_in,
                case when p.is_walk_in then null else si.customer_id end,
                case when p.is_walk_in then ${sameName(sql`si.customer_name_snapshot`)} else null end
       order by max(si.invoice_date) desc, count(*) desc
       limit ${q.limit}`);
    return {
      names: rows.rows.map((r) => ({ customerId: r.customer_id, isWalkIn: r.is_walk_in, name: r.name, bills: Number(r.bills), lastDate: r.last_date })),
    };
  }

  async list(query: unknown) {
    const q = parse(listSchema, query);
    const f = [];
    if (q.customerId) f.push(eq(salesInvoices.customerId, q.customerId));
    if (q.name) {
      f.push(sql`${sameName(sql`${salesInvoices.customerNameSnapshot}`)} = ${sameName(sql`${q.name}`)}`);
      f.push(sql`(select p.is_walk_in from parties p where p.id = "sales_invoices"."customer_id")`);
    }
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
        isWalkIn: sql<boolean>`(select p.is_walk_in from parties p where p.id = "sales_invoices"."customer_id")`,
        createdAt: salesInvoices.createdAt,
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
  @Get("names")
  names(@Query() query: unknown) {
    return this.bills.names(query);
  }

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

  @RequirePermission("bills.edit")
  @Post(":id/edit")
  @HttpCode(200)
  edit(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.bills.edit(actorOf(req), parse(uuidSchema, id), body);
  }

  @RequirePermission("bills.cancel")
  @Post(":id/cancel")
  cancel(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.bills.cancel(actorOf(req), parse(uuidSchema, id), body);
  }
}

export { toPaisa };
