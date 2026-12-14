import { Body, Controller, Get, Headers, Injectable, Param, Post, Query, Req } from "@nestjs/common";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db, type Tx } from "../../platform/database/database.module.js";
import { accounts, cashCounts, cashOuts } from "../../platform/database/schema/index.js";
import { AppError, notFound, parse } from "../../platform/http/errors.js";
import { fromPaisa, toPaisa } from "../../platform/http/money.js";
import { actorOf, RequirePermission, type AuthedRequest } from "../../platform/iam/auth.js";
import { AuditService, IdempotencyService, NumberingService, type Actor } from "../../platform/platform-services.js";
import { uuidv7 } from "../../platform/uuid.js";
import { ACCOUNT, LedgerService } from "../ledger/ledger.js";
import { isoDateSchema, moneyInputSchema, uuidSchema } from "../parties/customers.js";
import { requireIdempotencyKey } from "../payments/payments.js";

/**
 * The day book (roznamcha): what came into and went out of a money account on one day,
 * the cash the books expect at the end of it, and the cash actually counted.
 *
 * Every figure comes from journal_lines, so the day book always agrees with the ledger,
 * the khata and the Cash & Bank Accounts page.
 */

export const CASH_OUT_KINDS = ["EXPENSE", "OWNER_DRAWING", "TRANSFER"] as const;
const KIND_LABELS: Record<(typeof CASH_OUT_KINDS)[number], string> = {
  EXPENSE: "Expense",
  OWNER_DRAWING: "Owner took cash",
  TRANSFER: "Moved to",
};

const dayQuerySchema = z.object({ date: isoDateSchema.optional(), accountId: uuidSchema.optional() });

const cashOutSchema = z
  .object({
    date: isoDateSchema,
    kind: z.enum(CASH_OUT_KINDS),
    fromAccountId: uuidSchema,
    /** EXPENSE: the expense account; TRANSFER: the bank/wallet it went to; OWNER_DRAWING: leave out */
    toAccountId: uuidSchema.optional(),
    amount: moneyInputSchema.refine((p) => p > 0, "Amount must be more than zero"),
    paidTo: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.kind === "OWNER_DRAWING" || !!v.toAccountId, { message: "Choose where the money went", path: ["toAccountId"] });

const cancelSchema = z.object({ reason: z.string().trim().min(3, "Give a reason").max(300) });

const countSchema = z.object({
  date: isoDateSchema,
  accountId: uuidSchema.optional(),
  counted: moneyInputSchema.refine((p) => p >= 0, "Counted cash can't be negative"),
  notes: z.string().trim().max(300).optional(),
});

/** Today in Pakistan, as YYYY-MM-DD. */
async function todayPK(db: Db | Tx): Promise<string> {
  const [r] = (await db.execute<{ d: string }>(sql`select (now() at time zone 'Asia/Karachi')::date::text as d`)).rows;
  return r!.d;
}

/** Balance of an account from all ledger lines dated up to and including `date` (paisa). */
async function balanceThrough(db: Db | Tx, accountId: string, date: string): Promise<number> {
  const [r] = (
    await db.execute<{ b: string }>(sql`
      select coalesce(sum(jl.debit - jl.credit), 0)::numeric(18,2)::text as b
      from journal_lines jl join journal_entries je on je.id = jl.entry_id
      where jl.account_id = ${accountId} and je.entry_date <= ${date}::date`)
  ).rows;
  return toPaisa(r!.b);
}

@Injectable()
export class DayBookService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ledger: LedgerService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  private async cashAccountId(db: Db | Tx): Promise<string> {
    const [a] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.code, ACCOUNT.CASH_IN_SHOP));
    if (!a) throw new Error("Cash in Shop account missing");
    return a.id;
  }

  private async moneyAccount(db: Db | Tx, id: string) {
    const [a] = await db.select().from(accounts).where(eq(accounts.id, id));
    if (!a || !a.moneyKind) throw new AppError(422, "NOT_A_MONEY_ACCOUNT", "Choose a cash, bank or wallet account");
    if (!a.isActive) throw new AppError(422, "ACCOUNT_INACTIVE", `${a.name} is not active`);
    return a;
  }

  /** Accounts money can be spent on: the shop's expense heads. */
  async expenseAccounts() {
    const rows = await this.db
      .select({ id: accounts.id, code: accounts.code, name: accounts.name })
      .from(accounts)
      .where(and(eq(accounts.type, "EXPENSE"), eq(accounts.isActive, true), eq(accounts.isPostable, true)))
      .orderBy(asc(accounts.code));
    return { accounts: rows };
  }

  async day(query: unknown) {
    const q = parse(dayQuerySchema, query);
    const date = q.date ?? (await todayPK(this.db));
    const accountId = q.accountId ?? (await this.cashAccountId(this.db));
    const account = await this.moneyAccount(this.db, accountId).catch(() => {
      throw notFound("Money account");
    });

    const opening = await balanceThrough(this.db, accountId, prevDay(date));

    // Every ledger line on this account on this day, with what caused it.
    const lines = (
      await this.db.execute<{
        entry_id: string;
        posted_at: string;
        source_type: string;
        source_id: string;
        purpose: string;
        memo: string | null;
        debit: string;
        credit: string;
        doc_number: string | null;
        party_name: string | null;
        out_kind: string | null;
        out_to: string | null;
        paid_to: string | null;
        out_notes: string | null;
        method: string | null;
      }>(sql`
        select je.id as entry_id, je.posted_at::text, je.source_type, je.source_id, je.purpose, je.memo,
               jl.debit::text, jl.credit::text,
               coalesce(p.number, co.number) as doc_number,
               coalesce(pt.business_name, pt.name) as party_name,
               co.kind as out_kind,
               case when co.id is null then null when co.from_account_id = ${accountId} then ta.name else fa.name end as out_to,
               co.paid_to, co.notes as out_notes,
               (select string_agg(distinct pl.method, ', ') from payment_lines pl where pl.payment_id = p.id and pl.account_id = ${accountId}) as method
        from journal_lines jl
        join journal_entries je on je.id = jl.entry_id
        left join payments p on je.source_type = 'PAYMENT' and p.id = je.source_id
        left join parties pt on pt.id = p.party_id
        left join cash_outs co on je.source_type = 'CASH_OUT' and co.id = je.source_id
        left join accounts ta on ta.id = co.to_account_id
        left join accounts fa on fa.id = co.from_account_id
        where jl.account_id = ${accountId} and je.entry_date = ${date}::date
        order by je.posted_at, je.number, jl.line_no`)
    ).rows;

    let running = opening;
    let moneyIn = 0;
    let moneyOut = 0;
    const movements = lines.map((l) => {
      const inP = toPaisa(l.debit);
      const outP = toPaisa(l.credit);
      moneyIn += inP;
      moneyOut += outP;
      running += inP - outP;
      return {
        entryId: l.entry_id,
        at: l.posted_at,
        sourceType: l.source_type,
        sourceId: l.source_id,
        number: l.doc_number,
        description: describe(l),
        reversal: l.purpose === "REVERSAL",
        in: fromPaisa(inP),
        out: fromPaisa(outP),
        balance: fromPaisa(running),
      };
    });
    const expected = opening + moneyIn - moneyOut;

    // The same day for every money account, so bank and wallet movements are visible too.
    const all = (
      await this.db.execute<{ id: string; name: string; kind: string; opening: string; inflow: string; outflow: string }>(sql`
        select a.id, a.name, a.money_kind as kind,
          coalesce(sum(jl.debit - jl.credit) filter (where je.entry_date < ${date}::date), 0)::numeric(18,2)::text as opening,
          coalesce(sum(jl.debit) filter (where je.entry_date = ${date}::date), 0)::numeric(18,2)::text as inflow,
          coalesce(sum(jl.credit) filter (where je.entry_date = ${date}::date), 0)::numeric(18,2)::text as outflow
        from accounts a
        left join journal_lines jl on jl.account_id = a.id
        left join journal_entries je on je.id = jl.entry_id
        where a.money_kind is not null
        group by a.id order by a.code`)
    ).rows.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      opening: r.opening,
      in: r.inflow,
      out: r.outflow,
      closing: fromPaisa(toPaisa(r.opening) + toPaisa(r.inflow) - toPaisa(r.outflow)),
    }));

    const [sales] = (
      await this.db.execute<{ bills: number; total: string }>(sql`
        select count(*)::int as bills, coalesce(sum(grand_total), 0)::numeric(18,2)::text as total
        from sales_invoices where status = 'POSTED' and invoice_date = ${date}::date`)
    ).rows;

    const outs = (
      await this.db.execute<{
        id: string; number: string; kind: string; amount: string; status: string; paid_to: string | null; notes: string | null;
        from_name: string; to_name: string; cancel_reason: string | null; created_at: string;
      }>(sql`
        select co.id, co.number, co.kind, co.amount::text, co.status, co.paid_to, co.notes, fa.name as from_name, ta.name as to_name,
               co.cancel_reason, co.created_at::text
        from cash_outs co join accounts fa on fa.id = co.from_account_id join accounts ta on ta.id = co.to_account_id
        where co.out_date = ${date}::date order by co.created_at`)
    ).rows.map((o) => ({
      id: o.id,
      number: o.number,
      kind: o.kind,
      amount: o.amount,
      status: o.status,
      paidTo: o.paid_to,
      notes: o.notes,
      fromAccount: o.from_name,
      toAccount: o.to_name,
      cancelReason: o.cancel_reason,
      createdAt: o.created_at,
    }));

    const counts = (
      await this.db.execute<{ id: string; expected: string; counted: string; notes: string | null; created_at: string; by: string }>(sql`
        select cc.id, cc.expected::text, cc.counted::text, cc.notes, cc.created_at::text, u.full_name as by
        from cash_counts cc join users u on u.id = cc.created_by
        where cc.count_date = ${date}::date and cc.account_id = ${accountId} order by cc.created_at desc`)
    ).rows.map((c) => ({
      id: c.id,
      expected: c.expected,
      counted: c.counted,
      difference: fromPaisa(toPaisa(c.counted) - toPaisa(c.expected)),
      notes: c.notes,
      createdAt: c.created_at,
      by: c.by,
    }));

    return {
      date,
      account: { id: account.id, name: account.name, kind: account.moneyKind },
      opening: fromPaisa(opening),
      moneyIn: fromPaisa(moneyIn),
      moneyOut: fromPaisa(moneyOut),
      expected: fromPaisa(expected),
      movements,
      accounts: all,
      sales: { bills: sales?.bills ?? 0, total: sales?.total ?? "0.00" },
      cashOuts: outs,
      counts,
    };
  }

  /** Records money taken out: an expense, the owner's own use, or a move to another money account. */
  async createCashOut(actor: Actor, key: string, body: unknown) {
    const input = parse(cashOutSchema, body);
    return this.db.transaction((tx) =>
      this.idempotency.run(tx, { key, userId: actor.userId, endpoint: "POST /daybook/cash-outs", body, status: 201 }, async () => {
        if (input.date > (await todayPK(tx))) throw new AppError(422, "FUTURE_DATE", "The date can't be in the future");
        const from = await this.moneyAccount(tx, input.fromAccountId);
        let toId: string;
        if (input.kind === "OWNER_DRAWING") {
          const [d] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.code, ACCOUNT.OWNER_DRAWINGS));
          if (!d) throw new Error("Owner Drawings account missing");
          toId = d.id;
        } else {
          const [to] = await tx.select().from(accounts).where(eq(accounts.id, input.toAccountId!));
          if (!to || !to.isActive || !to.isPostable) throw new AppError(422, "BAD_TARGET", "Choose where the money went");
          if (input.kind === "EXPENSE" && to.type !== "EXPENSE") throw new AppError(422, "BAD_TARGET", "Choose an expense type");
          if (input.kind === "TRANSFER" && (!to.moneyKind || to.id === from.id)) throw new AppError(422, "BAD_TARGET", "Choose another cash, bank or wallet account");
          toId = to.id;
        }

        const id = uuidv7();
        const number = await this.numbering.next(tx, "CASH_OUT", "CO", Number(input.date.slice(0, 4)), 4);
        await tx.insert(cashOuts).values({
          id,
          number,
          outDate: input.date,
          kind: input.kind,
          fromAccountId: from.id,
          toAccountId: toId,
          amount: fromPaisa(input.amount),
          paidTo: input.paidTo || null,
          notes: input.notes || null,
          idempotencyKey: key,
          createdBy: actor.userId,
        });
        // Dr expense / owner drawings / receiving account; Cr the account the money left
        await this.ledger.post(tx, actor, {
          entryDate: input.date,
          sourceType: "CASH_OUT",
          sourceId: id,
          memo: `Money out ${number}: ${KIND_LABELS[input.kind]}${input.paidTo ? ` — ${input.paidTo}` : ""}`,
          lines: [
            { accountId: toId, debit: input.amount, credit: 0 },
            { accountId: from.id, debit: 0, credit: input.amount },
          ],
        });
        await this.audit.log(tx, actor, "CASH_OUT_RECORDED", "cash_out", id, { number, ...input, amount: fromPaisa(input.amount), toAccountId: toId });
        return { cashOut: { id, number, date: input.date, kind: input.kind, amount: fromPaisa(input.amount) } };
      }),
    );
  }

  /** A mistake is undone with a reversing ledger entry; the entry stays visible, marked cancelled. */
  async cancelCashOut(actor: Actor, id: string, body: unknown) {
    const input = parse(cancelSchema, body);
    return this.db.transaction(async (tx) => {
      const [o] = await tx.select().from(cashOuts).where(eq(cashOuts.id, id)).for("update");
      if (!o) throw notFound("Money-out entry");
      if (o.status !== "POSTED") throw new AppError(409, "ALREADY_CANCELLED", "This entry is already cancelled");
      await tx.update(cashOuts).set({ status: "CANCELLED", cancelReason: input.reason, cancelledAt: new Date(), cancelledBy: actor.userId }).where(eq(cashOuts.id, id));
      await this.ledger.reverse(tx, actor, "CASH_OUT", id, o.outDate, `Money out ${o.number} cancelled — ${input.reason}`);
      await this.audit.log(tx, actor, "CASH_OUT_CANCELLED", "cash_out", id, { reason: input.reason }, { status: "POSTED" });
      return { cashOut: { id, number: o.number, status: "CANCELLED" } };
    });
  }

  /** Saves the cash counted at the end of a day next to what the books expected then. */
  async count(actor: Actor, body: unknown) {
    const input = parse(countSchema, body);
    return this.db.transaction(async (tx) => {
      if (input.date > (await todayPK(tx))) throw new AppError(422, "FUTURE_DATE", "The date can't be in the future");
      const accountId = input.accountId ?? (await this.cashAccountId(tx));
      await this.moneyAccount(tx, accountId);
      const expected = await balanceThrough(tx, accountId, input.date);
      const id = uuidv7();
      await tx.insert(cashCounts).values({ id, countDate: input.date, accountId, expected: fromPaisa(expected), counted: fromPaisa(input.counted), notes: input.notes || null, createdBy: actor.userId });
      await this.audit.log(tx, actor, "CASH_COUNTED", "cash_count", id, { date: input.date, accountId, expected: fromPaisa(expected), counted: fromPaisa(input.counted) });
      return { count: { id, date: input.date, expected: fromPaisa(expected), counted: fromPaisa(input.counted), difference: fromPaisa(input.counted - expected) } };
    });
  }
}

function prevDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function describe(l: { source_type: string; purpose: string; memo: string | null; party_name: string | null; out_kind: string | null; out_to: string | null; paid_to: string | null; out_notes: string | null; method: string | null }): string {
  const undo = l.purpose === "REVERSAL" ? " (cancelled)" : "";
  if (l.source_type === "PAYMENT") return `Payment from ${l.party_name ?? "customer"}${l.method ? ` · ${l.method.replaceAll("_", " ").toLowerCase()}` : ""}${undo}`;
  if (l.source_type === "CASH_OUT" && l.out_kind) {
    const base = l.out_kind === "EXPENSE" ? `${l.out_to}` : l.out_kind === "OWNER_DRAWING" ? "Owner took cash" : `Moved: ${l.out_to}`;
    return `${base}${l.paid_to ? ` — ${l.paid_to}` : ""}${l.out_notes ? ` · ${l.out_notes}` : ""}${undo}`;
  }
  if (l.source_type === "OPENING") return "Opening balance";
  return l.memo ?? l.source_type;
}

@Controller("daybook")
export class DayBookController {
  constructor(private readonly daybook: DayBookService) {}

  @RequirePermission("daybook.view")
  @Get()
  day(@Query() query: unknown) {
    return this.daybook.day(query);
  }

  @RequirePermission("daybook.view")
  @Get("expense-accounts")
  expenseAccounts() {
    return this.daybook.expenseAccounts();
  }

  @RequirePermission("daybook.create")
  @Post("cash-outs")
  createCashOut(@Body() body: unknown, @Headers("idempotency-key") key: string | undefined, @Req() req: AuthedRequest) {
    return this.daybook.createCashOut(actorOf(req), requireIdempotencyKey(key), body);
  }

  @RequirePermission("daybook.cancel")
  @Post("cash-outs/:id/cancel")
  cancelCashOut(@Param("id") id: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.daybook.cancelCashOut(actorOf(req), parse(uuidSchema, id), body);
  }

  @RequirePermission("daybook.create")
  @Post("counts")
  count(@Body() body: unknown, @Req() req: AuthedRequest) {
    return this.daybook.count(actorOf(req), body);
  }
}
