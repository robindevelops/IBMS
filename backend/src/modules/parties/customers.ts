import { Body, Controller, Get, Injectable, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db, type Tx } from "../../platform/database/database.module.js";
import { accounts, customerProfiles, journalEntries, parties, partyContacts } from "../../platform/database/schema/index.js";
import { AppError, notFound, parse } from "../../platform/http/errors.js";
import { fromPaisa, toPaisa } from "../../platform/http/money.js";
import { actorOf, RequirePermission, type AuthedRequest } from "../../platform/iam/auth.js";
import { AuditService, NumberingService, type Actor } from "../../platform/platform-services.js";
import { uuidv7 } from "../../platform/uuid.js";
import { ACCOUNT, LedgerService } from "../ledger/ledger.js";

/** Pakistani mobile/landline numbers to E.164 (+92…). Returns null if it can't be a valid number. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  let national: string;
  if (digits.startsWith("0092")) national = digits.slice(4);
  else if (digits.startsWith("92")) national = digits.slice(2);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else national = digits;
  if (national.length < 9 || national.length > 10) return null;
  return `+92${national}`;
}

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((d) => !Number.isNaN(Date.parse(d)), "Not a real date");
const moneyInput = z.union([z.string(), z.number()]).transform((v, ctx) => {
  try {
    return toPaisa(v);
  } catch {
    ctx.addIssue({ code: "custom", message: "Enter an amount with at most 2 decimals" });
    return z.NEVER;
  }
});

const customerSchema = z.object({
  name: z.string().trim().min(2, "Enter the customer's name").max(150),
  businessName: z.string().trim().max(150).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  cnic: z
    .string()
    .trim()
    .regex(/^\d{5}-?\d{7}-?\d$/, "CNIC must be 13 digits")
    .optional()
    .nullable(),
  ntn: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  partyType: z.enum(["RETAIL", "WHOLESALE", "TRAILER_MAKER", "WORKSHOP", "CONTRACTOR", "MACHINE_CLIENT", "OTHER"]).default("RETAIL"),
  creditLimit: moneyInput.optional(),
  paymentTermsDays: z.number().int().min(0).max(365).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  /** Set after the user has seen the duplicate-phone warning and still wants to save */
  confirmDuplicatePhone: z.boolean().optional(),
});

const updateSchema = customerSchema.partial().extend({ version: z.number().int().positive(), isActive: z.boolean().optional() });

const openingSchema = z.object({
  /** Positive: the customer owed us on that date. Negative: we held an advance. */
  amount: moneyInput.refine((p) => p !== 0, "Opening balance can't be zero"),
  asOf: isoDate,
  note: z.string().trim().max(300).optional(),
});

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  balance: z.enum(["owes", "advance", "clear"]).optional(),
  includeInactive: z.coerce.boolean().optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Receivable balance per party, straight from the journal (design §1.2). */
const balanceSql = sql<string>`coalesce((
  select sum(jl.debit - jl.credit) from journal_lines jl
  where jl.party_id = "parties"."id" and jl.account_id = (select id from ${accounts} where code = ${ACCOUNT.RECEIVABLE})
), 0)::numeric(18,2)`;

@Injectable()
export class CustomersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
  ) {}

  async create(actor: Actor, body: unknown) {
    const input = parse(customerSchema, body);
    const phone = input.phone ? normalisePhone(input.phone) : null;
    if (input.phone && !phone) throw new AppError(400, "INVALID_PHONE", "Enter a valid Pakistani phone number");
    return this.db.transaction(async (tx) => {
      if (phone && !input.confirmDuplicatePhone) {
        const same = await tx
          .select({ id: parties.id, code: parties.code, name: parties.name })
          .from(partyContacts)
          .innerJoin(parties, eq(parties.id, partyContacts.partyId))
          .where(eq(partyContacts.phone, phone));
        if (same.length) throw new AppError(409, "POSSIBLE_DUPLICATE", "A customer with this phone number already exists", { matches: same });
      }
      const id = uuidv7();
      const code = await this.numbering.next(tx, "CUSTOMER", "CUS", 0, 5);
      await tx.insert(parties).values({
        id,
        code,
        name: input.name,
        businessName: input.businessName || null,
        cnic: input.cnic ? input.cnic.replace(/-/g, "") : null,
        ntn: input.ntn || null,
        address: input.address || null,
        city: input.city || null,
        partyType: input.partyType,
        notes: input.notes || null,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      });
      await tx.insert(customerProfiles).values({ partyId: id, creditLimit: fromPaisa(input.creditLimit ?? 0), paymentTermsDays: input.paymentTermsDays ?? 0 });
      if (phone) await tx.insert(partyContacts).values({ id: uuidv7(), partyId: id, phone, label: "Mobile" });
      await this.audit.log(tx, actor, "CUSTOMER_CREATED", "party", id, { code, ...input, phone, cnic: input.cnic ? "(set)" : null });
      return this.getById(tx, id);
    });
  }

  async update(actor: Actor, id: string, body: unknown) {
    const input = parse(updateSchema, body);
    return this.db.transaction(async (tx) => {
      const before = await this.getById(tx, id);
      if (before.isWalkIn) throw new AppError(409, "WALK_IN_LOCKED", "The walk-in account can't be edited");
      const patch: Partial<typeof parties.$inferInsert> = { updatedAt: new Date(), updatedBy: actor.userId, version: before.version + 1 };
      for (const k of ["name", "businessName", "ntn", "address", "city", "partyType", "notes", "isActive"] as const) {
        if (input[k] !== undefined) (patch as Record<string, unknown>)[k] = input[k] === "" ? null : input[k];
      }
      if (input.cnic !== undefined) patch.cnic = input.cnic ? input.cnic.replace(/-/g, "") : null;
      // Optimistic locking: the edit only applies to the version the user saw.
      const updated = await tx.update(parties).set(patch).where(and(eq(parties.id, id), eq(parties.version, input.version))).returning({ id: parties.id });
      if (!updated.length) throw new AppError(409, "EDIT_CONFLICT", "Someone else changed this customer. Reload and try again.");
      if (input.creditLimit !== undefined || input.paymentTermsDays !== undefined) {
        await tx
          .update(customerProfiles)
          .set({
            ...(input.creditLimit !== undefined ? { creditLimit: fromPaisa(input.creditLimit) } : {}),
            ...(input.paymentTermsDays !== undefined ? { paymentTermsDays: input.paymentTermsDays } : {}),
          })
          .where(eq(customerProfiles.partyId, id));
      }
      if (input.phone !== undefined) {
        const phone = input.phone ? normalisePhone(input.phone) : null;
        if (input.phone && !phone) throw new AppError(400, "INVALID_PHONE", "Enter a valid Pakistani phone number");
        const [existing] = await tx.select().from(partyContacts).where(eq(partyContacts.partyId, id)).limit(1);
        if (existing && phone) await tx.update(partyContacts).set({ phone }).where(eq(partyContacts.id, existing.id));
        else if (existing && !phone) await tx.delete(partyContacts).where(eq(partyContacts.id, existing.id));
        else if (phone) await tx.insert(partyContacts).values({ id: uuidv7(), partyId: id, phone, label: "Mobile" });
      }
      const after = await this.getById(tx, id);
      await this.audit.log(tx, actor, "CUSTOMER_UPDATED", "party", id, after, before);
      return after;
    });
  }

  /**
   * Opening balance brought forward from the paper khata at go-live. Posted once per
   * customer as an OPENING journal entry against Opening Balance Equity.
   */
  async setOpeningBalance(actor: Actor, id: string, body: unknown) {
    const input = parse(openingSchema, body);
    return this.db.transaction(async (tx) => {
      const c = await this.getById(tx, id);
      if (c.isWalkIn) throw new AppError(409, "WALK_IN_LOCKED", "The walk-in account has no khata");
      const [existing] = await tx.select({ id: journalEntries.id }).from(journalEntries).where(and(eq(journalEntries.sourceType, "OPENING"), eq(journalEntries.sourceId, id)));
      if (existing) throw new AppError(409, "OPENING_EXISTS", "This customer's opening balance is already recorded");
      const amt = Math.abs(input.amount);
      const owes = input.amount > 0;
      await this.ledger.post(tx, actor, {
        entryDate: input.asOf,
        sourceType: "OPENING",
        sourceId: id,
        memo: `Opening balance brought forward${input.note ? ` — ${input.note}` : ""}`,
        lines: [
          { accountCode: ACCOUNT.RECEIVABLE, partyId: id, debit: owes ? amt : 0, credit: owes ? 0 : amt },
          { accountCode: ACCOUNT.OPENING_EQUITY, debit: owes ? 0 : amt, credit: owes ? amt : 0 },
        ],
      });
      await this.audit.log(tx, actor, "CUSTOMER_OPENING_BALANCE", "party", id, { amount: fromPaisa(input.amount), asOf: input.asOf, note: input.note });
      return this.getById(tx, id);
    });
  }

  async getById(db: Db | Tx, id: string) {
    const [row] = await db
      .select({
        id: parties.id,
        code: parties.code,
        name: parties.name,
        businessName: parties.businessName,
        cnic: parties.cnic,
        ntn: parties.ntn,
        address: parties.address,
        city: parties.city,
        partyType: parties.partyType,
        isWalkIn: parties.isWalkIn,
        isActive: parties.isActive,
        notes: parties.notes,
        version: parties.version,
        creditLimit: customerProfiles.creditLimit,
        paymentTermsDays: customerProfiles.paymentTermsDays,
        phone: sql<string | null>`(select phone from party_contacts pc where pc.party_id = "parties"."id" order by pc.id limit 1)`,
        balance: balanceSql,
        createdAt: parties.createdAt,
      })
      .from(parties)
      .innerJoin(customerProfiles, eq(customerProfiles.partyId, parties.id))
      .where(eq(parties.id, id));
    if (!row) throw notFound("Customer");
    return { ...row, cnic: row.cnic ? `${row.cnic.slice(0, 5)}-*******-${row.cnic.slice(-1)}` : null };
  }

  async list(query: unknown) {
    const q = parse(listSchema, query);
    const filters = [eq(parties.isWalkIn, false)];
    if (!q.includeInactive) filters.push(eq(parties.isActive, true));
    if (q.q) {
      const like = `%${q.q.replace(/[%_\\]/g, "\\$&")}%`;
      const phone = normalisePhone(q.q);
      filters.push(
        or(
          ilike(parties.name, like),
          ilike(parties.businessName, like),
          ilike(parties.code, like),
          ilike(parties.city, like),
          sql`exists (select 1 from party_contacts pc where pc.party_id = "parties"."id" and pc.phone like ${phone ? `%${phone.slice(3)}%` : like})`,
        )!,
      );
    }
    if (q.balance === "owes") filters.push(sql`${balanceSql} > 0`);
    if (q.balance === "advance") filters.push(sql`${balanceSql} < 0`);
    if (q.balance === "clear") filters.push(sql`${balanceSql} = 0`);
    const rows = await this.db
      .select({
        id: parties.id,
        code: parties.code,
        name: parties.name,
        businessName: parties.businessName,
        city: parties.city,
        isActive: parties.isActive,
        phone: sql<string | null>`(select phone from party_contacts pc where pc.party_id = "parties"."id" order by pc.id limit 1)`,
        balance: balanceSql,
        billed: sql<string>`coalesce((select sum(jl.debit - jl.credit) from journal_lines jl join journal_entries je on je.id = jl.entry_id
          where jl.party_id = "parties"."id" and je.source_type = 'SALES_INVOICE' and jl.account_id = (select id from ${accounts} where code = ${ACCOUNT.RECEIVABLE})), 0)::numeric(18,2)`,
        received: sql<string>`coalesce((select sum(jl.credit - jl.debit) from journal_lines jl join journal_entries je on je.id = jl.entry_id
          where jl.party_id = "parties"."id" and je.source_type = 'PAYMENT' and jl.account_id = (select id from ${accounts} where code = ${ACCOUNT.RECEIVABLE})), 0)::numeric(18,2)`,
        lastActivity: sql<string | null>`(select max(je.entry_date)::text from journal_lines jl join journal_entries je on je.id = jl.entry_id where jl.party_id = "parties"."id")`,
        creditLimit: customerProfiles.creditLimit,
        partyType: parties.partyType,
        total: sql<number>`count(*) over ()`.mapWith(Number),
      })
      .from(parties)
      .innerJoin(customerProfiles, eq(customerProfiles.partyId, parties.id))
      .where(and(...filters))
      .orderBy(desc(balanceSql), asc(parties.name))
      .limit(q.limit)
      .offset(q.offset);
    return { customers: rows.map(({ total: _t, ...r }) => r), total: rows[0]?.total ?? 0 };
  }

  /**
   * The khata: totals that explain the balance, plus every ledger line with a running
   * balance (from the v_party_ledger view over the journal).
   */
  async khata(id: string) {
    const customer = await this.getById(this.db, id);
    const entries = await this.db.execute<{
      entry_date: string;
      entry_number: string;
      source_type: string;
      source_id: string;
      purpose: string;
      memo: string | null;
      debit: string;
      credit: string;
      running_balance: string;
      document_number: string | null;
    }>(sql`
      select l.entry_date, l.entry_number, l.source_type, l.source_id, l.purpose, l.memo, l.debit, l.credit, l.running_balance,
             coalesce(si.number, p.number) as document_number
      from v_party_ledger l
      left join sales_invoices si on l.source_type = 'SALES_INVOICE' and si.id = l.source_id
      left join payments p on l.source_type = 'PAYMENT' and p.id = l.source_id
      where l.party_id = ${id} and l.control_account = ${ACCOUNT.RECEIVABLE}
      order by l.entry_date, l.posted_at, l.entry_number`);
    let opening = 0;
    let billed = 0;
    let received = 0;
    for (const e of entries.rows) {
      const net = toPaisa(e.debit) - toPaisa(e.credit);
      if (e.source_type === "OPENING") opening += net;
      else if (e.source_type === "SALES_INVOICE") billed += net; // a cancellation's reversal nets the bill out
      else if (e.source_type === "PAYMENT") received -= net; // a reversed payment nets out
    }
    const [bills] = (
      await this.db.execute<{ bill_count: string; open_bills: string; pending: string }>(sql`
      select count(*) filter (where si.status = 'POSTED') as bill_count,
             count(*) filter (where b.outstanding > 0) as open_bills,
             coalesce(sum(b.outstanding), 0)::numeric(18,2) as pending
      from sales_invoices si join v_sales_invoice_balances b on b.id = si.id
      where si.customer_id = ${id}`)
    ).rows;
    return {
      customer,
      summary: {
        opening: fromPaisa(opening),
        billed: fromPaisa(billed),
        received: fromPaisa(received),
        balance: customer.balance,
        billCount: Number(bills?.bill_count ?? 0),
        openBills: Number(bills?.open_bills ?? 0),
        pendingOnBills: bills?.pending ?? "0.00",
      },
      entries: entries.rows.map((e) => ({
        date: e.entry_date,
        type: e.purpose === "REVERSAL" ? `${e.source_type}_REVERSAL` : /^EDIT\d+_REVERSAL$/.test(e.purpose) ? "SALES_INVOICE_EDIT_OUT" : /^EDIT\d+$/.test(e.purpose) ? "SALES_INVOICE_EDIT" : e.source_type,
        sourceId: e.source_id,
        documentNumber: e.document_number,
        description: e.memo,
        debit: e.debit,
        credit: e.credit,
        balance: e.running_balance,
      })),
    };
  }
}

@Controller("customers")
export class CustomersController {
  constructor(private readonly customers: CustomersService, @InjectDb() private readonly db: Db) {}

  @RequirePermission("customers.view")
  @Get()
  list(@Query() query: unknown) {
    return this.customers.list(query);
  }

  @RequirePermission("customers.manage")
  @Post()
  async create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return { customer: await this.customers.create(actorOf(req), body) };
  }

  @RequirePermission("customers.view")
  @Get(":id")
  async get(@Param("id") id: string) {
    return { customer: await this.customers.getById(this.db, parse(uuid, id)) };
  }

  @RequirePermission("customers.manage")
  @Patch(":id")
  async update(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { customer: await this.customers.update(actorOf(req), parse(uuid, id), body) };
  }

  @RequirePermission("customers.opening_balance")
  @Post(":id/opening-balance")
  async opening(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return { customer: await this.customers.setOpeningBalance(actorOf(req), parse(uuid, id), body) };
  }

  @RequirePermission("customers.view")
  @Get(":id/khata")
  khata(@Param("id") id: string) {
    return this.customers.khata(parse(uuid, id));
  }
}

export { uuid as uuidSchema, isoDate as isoDateSchema, moneyInput as moneyInputSchema };
