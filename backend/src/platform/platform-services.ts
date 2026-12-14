import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { and, eq, sql } from "drizzle-orm";
import { uuidv7 } from "./uuid.js";
import type { Tx } from "./database/database.module.js";
import { auditLogs, documentSeries, idempotencyKeys } from "./database/schema/index.js";
import { AppError } from "./http/errors.js";

/** Who is acting, for audit and created_by columns. */
export interface Actor {
  userId: string;
  ip?: string | null;
  requestId?: string | null;
}

@Injectable()
export class AuditService {
  async log(tx: Tx, actor: Actor, action: string, entityType: string, entityId: string | null, after?: unknown, before?: unknown): Promise<void> {
    await tx.insert(auditLogs).values({
      userId: actor.userId,
      action,
      entityType,
      entityId,
      before: before ?? null,
      after: after ?? null,
      ip: actor.ip ?? null,
      requestId: actor.requestId ?? null,
    });
  }
}

/**
 * Gapless document numbers (architecture §2.4): one row per series and year, locked
 * FOR UPDATE in the same transaction, so a rolled-back document never uses up a number.
 */
@Injectable()
export class NumberingService {
  /**
   * The next number of a series, gapless per document type and year.
   * Styles: "full" = PREFIX-2026-000001 (or PREFIX-00001 when there's no year);
   * "short-year" = 26-0001 (bills, chosen by the owner 13 Dec 2026).
   */
  async next(tx: Tx, docType: string, prefix: string, year: number, pad: number, style: "full" | "short-year" = "full"): Promise<string> {
    await tx
      .insert(documentSeries)
      .values({ id: uuidv7(), docType, prefix, year, nextNumber: 1 })
      .onConflictDoNothing({ target: [documentSeries.docType, documentSeries.year] });
    const [row] = await tx
      .select()
      .from(documentSeries)
      .where(and(eq(documentSeries.docType, docType), eq(documentSeries.year, year)))
      .for("update");
    if (!row) throw new Error(`Document series ${docType}/${year} missing`);
    await tx
      .update(documentSeries)
      .set({ nextNumber: sql`${documentSeries.nextNumber} + 1` })
      .where(eq(documentSeries.id, row.id));
    const n = String(row.nextNumber).padStart(pad, "0");
    if (style === "short-year" && year > 0) return `${String(year % 100).padStart(2, "0")}-${n}`;
    return year > 0 ? `${row.prefix}-${year}-${n}` : `${row.prefix}-${n}`;
  }
}

/**
 * Idempotency keys (architecture §2.4). The key row is written in the same transaction
 * as the business change: a retry after success gets the stored response; a concurrent
 * retry waits on the unique key and then gets the stored response; a failed attempt
 * leaves no key behind, so it can be retried.
 */
@Injectable()
export class IdempotencyService {
  async run<T extends object>(tx: Tx, args: { key: string; userId: string; endpoint: string; body: unknown; status: number }, work: () => Promise<T>): Promise<T> {
    const requestHash = createHash("sha256").update(JSON.stringify(args.body ?? null)).digest("hex");
    const inserted = await tx
      .insert(idempotencyKeys)
      .values({ key: args.key, userId: args.userId, endpoint: args.endpoint, requestHash, responseStatus: 0, response: {} })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    if (inserted.length === 0) {
      const [existing] = await tx.select().from(idempotencyKeys).where(eq(idempotencyKeys.key, args.key));
      if (!existing || existing.userId !== args.userId || existing.endpoint !== args.endpoint || existing.requestHash !== requestHash) {
        throw new AppError(422, "IDEMPOTENCY_KEY_REUSED", "This request key was already used for a different request");
      }
      return existing.response as T;
    }
    const result = await work();
    await tx.update(idempotencyKeys).set({ responseStatus: args.status, response: result }).where(eq(idempotencyKeys.key, args.key));
    return result;
  }
}
