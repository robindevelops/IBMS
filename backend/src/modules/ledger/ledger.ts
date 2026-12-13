import { Body, Controller, Get, Injectable, Post, Req } from "@nestjs/common";
import { and, asc, eq, inArray, isNotNull, like, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db, type DbOrTx, type Tx } from "../../platform/database/database.module.js";
import { accounts, journalEntries, journalLines } from "../../platform/database/schema/index.js";
import { AppError, parse } from "../../platform/http/errors.js";
import { fromPaisa, toPaisa } from "../../platform/http/money.js";
import { actorOf, RequirePermission, type AuthedRequest } from "../../platform/iam/auth.js";
import { AuditService, NumberingService, type Actor } from "../../platform/platform-services.js";
import { uuidv7 } from "../../platform/uuid.js";

/** Fixed account codes used by the posting rules (seeded in 0002_reference_data.sql). */
export const ACCOUNT = {
  CASH_IN_SHOP: "1100",
  BANKS_GROUP: "1200",
  WALLETS_GROUP: "1250",
  RECEIVABLE: "1300",
  EMPLOYEE_ADVANCES: "1400",
  OWNER_DRAWINGS: "3200",
  OPENING_EQUITY: "3900",
  SALES: "4100",
  SALES_DISCOUNTS: "4190",
  OTHER_INCOME: "4300",
  STAFF_EIDI: "5700",
  STAFF_BONUSES: "5710",
  STAFF_GIFTS: "5720",
} as const;

export interface PostingLine {
  accountCode?: string;
  accountId?: string;
  /** paisa, exactly one of debit/credit > 0 */
  debit: number;
  credit: number;
  partyId?: string | null;
  memo?: string;
}

export interface Posting {
  entryDate: string;
  sourceType: "SALES_INVOICE" | "PAYMENT" | "OPENING" | "CASH_OUT" | "EMPLOYEE_TX";
  sourceId: string;
  /** MAIN, REVERSAL, or for an edited bill EDIT<n> (new amounts) and EDIT<n>_REVERSAL (old amounts taken out) */
  purpose?: string;
  memo: string;
  lines: PostingLine[];
}

/**
 * The general-ledger posting engine (architecture §2.1 rule 1): the only code that
 * writes journal rows. It refuses unbalanced or empty entries before the database
 * does (the database checks again at commit).
 */
@Injectable()
export class LedgerService {
  constructor(private readonly numbering: NumberingService) {}

  async post(tx: Tx, actor: Actor, posting: Posting, reversesEntryId?: string): Promise<string> {
    const lines = posting.lines.filter((l) => l.debit > 0 || l.credit > 0);
    const debit = lines.reduce((s, l) => s + l.debit, 0);
    const credit = lines.reduce((s, l) => s + l.credit, 0);
    if (lines.length < 2 || debit !== credit) throw new Error(`Unbalanced posting for ${posting.sourceType} ${posting.sourceId}: ${debit} vs ${credit}`);
    const codes = [...new Set(lines.map((l) => l.accountCode).filter((c): c is string => !!c))];
    const byCode = new Map<string, string>();
    if (codes.length) {
      for (const a of await tx.select({ id: accounts.id, code: accounts.code }).from(accounts).where(inArray(accounts.code, codes))) byCode.set(a.code, a.id);
    }
    const id = uuidv7();
    const number = await this.numbering.next(tx, "JOURNAL", "JE", Number(posting.entryDate.slice(0, 4)), 7);
    await tx.insert(journalEntries).values({
      id,
      number,
      entryDate: posting.entryDate,
      sourceType: posting.sourceType,
      sourceId: posting.sourceId,
      purpose: posting.purpose ?? "MAIN",
      reversesEntryId: reversesEntryId ?? null,
      memo: posting.memo,
      postedBy: actor.userId,
    });
    await tx.insert(journalLines).values(
      lines.map((l, i) => {
        const accountId = l.accountId ?? byCode.get(l.accountCode ?? "");
        if (!accountId) throw new Error(`Unknown account ${l.accountCode}`);
        return { id: uuidv7(), entryId: id, lineNo: i + 1, accountId, debit: fromPaisa(l.debit), credit: fromPaisa(l.credit), partyId: l.partyId ?? null, lineMemo: l.memo ?? null };
      }),
    );
    return id;
  }

  /** Posts the mirror image of the MAIN entry of a document, dated `entryDate`. */
  /**
   * Posts the mirror image of one entry of a document. By default it reverses the MAIN
   * entry with a REVERSAL; an edited bill reverses its current entry under another purpose.
   */
  async reverse(
    tx: Tx,
    actor: Actor,
    sourceType: Posting["sourceType"],
    sourceId: string,
    entryDate: string,
    memo: string,
    opts: { of?: string; as?: string } = {},
  ): Promise<string> {
    const [entry] = await tx
      .select()
      .from(journalEntries)
      .where(and(eq(journalEntries.sourceType, sourceType), eq(journalEntries.sourceId, sourceId), eq(journalEntries.purpose, opts.of ?? "MAIN")));
    if (!entry) throw new Error(`No ledger entry for ${sourceType} ${sourceId}`);
    const lines = await tx.select().from(journalLines).where(eq(journalLines.entryId, entry.id)).orderBy(asc(journalLines.lineNo));
    return this.post(
      tx,
      actor,
      {
        entryDate,
        sourceType,
        sourceId,
        purpose: opts.as ?? "REVERSAL",
        memo,
        lines: lines.map((l) => ({ accountId: l.accountId, debit: toPaisa(l.credit), credit: toPaisa(l.debit), partyId: l.partyId })),
      },
      entry.id,
    );
  }
}

/** Accounts a payment can land in (cash, bank, wallet), with their current balance. */
export async function moneyAccounts(db: DbOrTx) {
  const rows = await db
    .select({
      id: accounts.id,
      code: accounts.code,
      name: accounts.name,
      kind: accounts.moneyKind,
      isActive: accounts.isActive,
      balance: sql<string>`coalesce((select sum(jl.debit - jl.credit) from journal_lines jl where jl.account_id = "accounts"."id"), 0)::numeric(18,2)`,
    })
    .from(accounts)
    .where(isNotNull(accounts.moneyKind))
    .orderBy(asc(accounts.code));
  return rows;
}

const newMoneyAccountSchema = z.object({
  kind: z.enum(["BANK", "WALLET"]),
  name: z.string().trim().min(2).max(120),
});

@Controller("accounts")
export class AccountsController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  @RequirePermission("accounts.view")
  @Get("money")
  async list() {
    return { accounts: await moneyAccounts(this.db) };
  }

  /** Adds a real bank account or mobile wallet. None are pre-created, so no names are invented. */
  @RequirePermission("accounts.manage")
  @Post("money")
  async create(@Body() body: unknown, @Req() req: AuthedRequest) {
    const input = parse(newMoneyAccountSchema, body);
    const actor = actorOf(req);
    return this.db.transaction(async (tx) => {
      const groupCode = input.kind === "BANK" ? ACCOUNT.BANKS_GROUP : ACCOUNT.WALLETS_GROUP;
      const [group] = await tx.select().from(accounts).where(eq(accounts.code, groupCode)).for("update");
      if (!group) throw new Error("Account group missing");
      const siblings = await tx.select({ code: accounts.code }).from(accounts).where(like(accounts.code, `${groupCode.slice(0, 2)}%`));
      const used = new Set(siblings.map((s) => Number(s.code)));
      let code = Number(groupCode) + 1;
      while (used.has(code)) code++;
      if (code >= Number(groupCode) + (input.kind === "BANK" ? 50 : 50)) throw new AppError(409, "TOO_MANY_ACCOUNTS", "No free account code left in this group");
      const id = uuidv7();
      await tx.insert(accounts).values({ id, code: String(code), name: input.name, type: "ASSET", parentId: group.id, isPostable: true, moneyKind: input.kind });
      await this.audit.log(tx, actor, "MONEY_ACCOUNT_CREATED", "account", id, { code: String(code), ...input });
      return { account: { id, code: String(code), name: input.name, kind: input.kind, balance: "0.00" } };
    });
  }
}
