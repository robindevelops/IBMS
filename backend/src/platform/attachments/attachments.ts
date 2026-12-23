import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Body, Controller, Get, HttpCode, Injectable, Param, Post, Query, Req, Res } from "@nestjs/common";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Response } from "express";
import { z } from "zod";
import { InjectDb, type Db } from "../database/database.module.js";
import { attachments, payments, salesInvoices, users } from "../database/schema/index.js";
import { AppError, notFound, parse } from "../http/errors.js";
import { actorOf, AnyLoggedInUser, type AuthedRequest, type SessionUser } from "../iam/auth.js";
import { AuditService, type Actor } from "../platform-services.js";
import { uuidv7 } from "../uuid.js";

/**
 * Photo & PDF attachments for bills and payments (bank/JazzCash/EasyPaisa slips, cheques,
 * paper bill-book scans).
 *
 * Rules:
 * - Files are stored on disk under STORAGE_DIR (default: backend/storage/attachments/YYYY/MM/).
 * - Magic bytes are verified against the declared MIME type (JPEG, PNG, WebP, PDF only; max 5 MB).
 * - Nothing is deleted: "removing" an attachment hides it with a reason; the file and DB row stay.
 */

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
type AllowedMime = (typeof ALLOWED_MIMES)[number];

const EXT_BY_MIME: Record<AllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const ENTITY_TYPES = ["sales_invoice", "payment"] as const;
type EntityType = (typeof ENTITY_TYPES)[number];

const listQuerySchema = z.object({
  entityType: z.enum(ENTITY_TYPES),
  entityId: z.uuid(),
  includeRemoved: z.coerce.boolean().optional(),
});

const uploadSchema = z.object({
  entityType: z.enum(ENTITY_TYPES),
  entityId: z.uuid(),
  fileName: z.string().trim().min(1, "File name is required").max(180),
  mimeType: z.enum(ALLOWED_MIMES),
  /** Raw base64 or a data: URL */
  dataBase64: z.string().min(8, "File is empty").max(Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 128, "File is too large (max 5 MB)"),
  caption: z.string().trim().max(300).optional(),
});

const removeSchema = z.object({
  reason: z.string().trim().min(3, "Give a reason").max(300),
});

function storageRoot(): string {
  return path.resolve(process.env.STORAGE_DIR || path.join(process.cwd(), "storage"));
}

function detectMime(buf: Buffer): AllowedMime | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) return "image/png";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  return null;
}

function requirePerm(user: SessionUser, perm: string) {
  if (!user.permissions.includes(perm)) throw new AppError(403, "FORBIDDEN", "You do not have permission for this action");
}

function viewPermFor(entityType: EntityType): string {
  return entityType === "sales_invoice" ? "bills.view" : "payments.view";
}

function uploadPermFor(entityType: EntityType): string {
  return entityType === "sales_invoice" ? "bills.create" : "payments.create";
}

function safeFileName(name: string): string {
  return name.replace(/[^\w.\- ()]/g, "_").slice(0, 140) || "attachment";
}

@Injectable()
export class AttachmentsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async assertEntityExists(entityType: EntityType, entityId: string) {
    if (entityType === "sales_invoice") {
      const [row] = await this.db.select({ id: salesInvoices.id }).from(salesInvoices).where(eq(salesInvoices.id, entityId));
      if (!row) throw notFound("Bill");
    } else {
      const [row] = await this.db.select({ id: payments.id }).from(payments).where(eq(payments.id, entityId));
      if (!row) throw notFound("Payment");
    }
  }

  async list(user: SessionUser, query: unknown) {
    const q = parse(listQuerySchema, query);
    requirePerm(user, viewPermFor(q.entityType));
    const where = q.includeRemoved
      ? and(eq(attachments.entityType, q.entityType), eq(attachments.entityId, q.entityId))
      : and(eq(attachments.entityType, q.entityType), eq(attachments.entityId, q.entityId), isNull(attachments.removedAt));
    const rows = await this.db
      .select({
        id: attachments.id,
        entityType: attachments.entityType,
        entityId: attachments.entityId,
        fileName: attachments.fileName,
        mimeType: attachments.mimeType,
        sizeBytes: attachments.sizeBytes,
        sha256: attachments.sha256,
        caption: attachments.caption,
        uploadedBy: attachments.uploadedBy,
        uploadedByName: users.fullName,
        uploadedAt: attachments.uploadedAt,
        removedAt: attachments.removedAt,
        removedBy: attachments.removedBy,
        removeReason: attachments.removeReason,
      })
      .from(attachments)
      .innerJoin(users, eq(users.id, attachments.uploadedBy))
      .where(where)
      .orderBy(asc(attachments.uploadedAt));

    const removerIds = [...new Set(rows.map((r) => r.removedBy).filter((x): x is string => !!x))];
    const removers = new Map<string, string>();
    for (const rid of removerIds) {
      const [u] = await this.db.select({ fullName: users.fullName }).from(users).where(eq(users.id, rid));
      if (u) removers.set(rid, u.fullName);
    }

    return {
      attachments: rows.map((r) => ({
        id: r.id,
        entityType: r.entityType as EntityType,
        entityId: r.entityId,
        fileName: r.fileName,
        mimeType: r.mimeType,
        sizeBytes: r.sizeBytes,
        sha256: r.sha256,
        caption: r.caption,
        uploadedBy: r.uploadedBy,
        uploadedByName: r.uploadedByName,
        uploadedAt: r.uploadedAt.toISOString(),
        removedAt: r.removedAt ? r.removedAt.toISOString() : null,
        removedByName: r.removedBy ? (removers.get(r.removedBy) ?? null) : null,
        removeReason: r.removeReason,
      })),
    };
  }

  async upload(user: SessionUser, actor: Actor, body: unknown) {
    const input = parse(uploadSchema, body);
    requirePerm(user, uploadPermFor(input.entityType));
    await this.assertEntityExists(input.entityType, input.entityId);

    const rawBase64 = input.dataBase64.includes(",") ? input.dataBase64.slice(input.dataBase64.indexOf(",") + 1) : input.dataBase64;
    const buf = Buffer.from(rawBase64, "base64");
    if (buf.length === 0) throw new AppError(422, "BAD_FILE", "The file is empty");
    if (buf.length > MAX_ATTACHMENT_BYTES) throw new AppError(422, "FILE_TOO_LARGE", "Maximum file size is 5 MB");

    const actualMime = detectMime(buf);
    if (!actualMime || actualMime !== input.mimeType) {
      throw new AppError(422, "BAD_FILE", "Only JPEG, PNG, WebP photos and PDF files are allowed");
    }

    const id = uuidv7();
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const now = new Date();
    const relPath = path.join("attachments", String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, "0"), `${id}.${EXT_BY_MIME[actualMime]}`);
    const root = storageRoot();
    const absPath = path.resolve(root, relPath);
    if (!absPath.startsWith(root + path.sep)) throw new AppError(500, "STORAGE_ERROR", "Invalid storage path");

    await mkdir(path.dirname(absPath), { recursive: true });
    await writeFile(absPath, buf, { flag: "wx" });

    const cleanName = safeFileName(input.fileName);
    await this.db.transaction(async (tx) => {
      await tx.insert(attachments).values({
        id,
        entityType: input.entityType,
        entityId: input.entityId,
        fileName: cleanName,
        mimeType: actualMime,
        sizeBytes: buf.length,
        sha256,
        storagePath: relPath,
        caption: input.caption || null,
        uploadedBy: actor.userId,
      });
      await this.audit.log(tx, actor, "ATTACHMENT_UPLOADED", "attachment", id, {
        entityType: input.entityType,
        entityId: input.entityId,
        fileName: cleanName,
        mimeType: actualMime,
        sizeBytes: buf.length,
        sha256,
      });
    });

    return {
      attachment: {
        id,
        entityType: input.entityType,
        entityId: input.entityId,
        fileName: cleanName,
        mimeType: actualMime,
        sizeBytes: buf.length,
        sha256,
        caption: input.caption || null,
        uploadedBy: actor.userId,
        uploadedByName: user.fullName,
        uploadedAt: now.toISOString(),
        removedAt: null,
        removedByName: null,
        removeReason: null,
      },
    };
  }

  async readFile(user: SessionUser, id: string): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const [row] = await this.db.select().from(attachments).where(eq(attachments.id, id));
    if (!row) throw notFound("Attachment");
    requirePerm(user, viewPermFor(row.entityType as EntityType));
    const root = storageRoot();
    const absPath = path.resolve(root, row.storagePath);
    if (!absPath.startsWith(root + path.sep)) throw new AppError(500, "STORAGE_ERROR", "Invalid storage path");
    try {
      const buffer = await readFile(absPath);
      return { buffer, mimeType: row.mimeType, fileName: row.fileName };
    } catch {
      throw new AppError(404, "FILE_MISSING", "The stored file could not be found on disk");
    }
  }

  async remove(user: SessionUser, actor: Actor, id: string, body: unknown) {
    requirePerm(user, "attachments.remove");
    const input = parse(removeSchema, body);
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(attachments).where(eq(attachments.id, id)).for("update");
      if (!row) throw notFound("Attachment");
      if (row.removedAt) throw new AppError(422, "ALREADY_REMOVED", "This attachment is already hidden");
      await tx
        .update(attachments)
        .set({ removedAt: new Date(), removedBy: actor.userId, removeReason: input.reason })
        .where(eq(attachments.id, id));
      await this.audit.log(tx, actor, "ATTACHMENT_REMOVED", "attachment", id, {
        entityType: row.entityType,
        entityId: row.entityId,
        fileName: row.fileName,
        reason: input.reason,
      });
    });
  }
}

@Controller("attachments")
export class AttachmentsController {
  constructor(private readonly service: AttachmentsService) {}

  @AnyLoggedInUser()
  @Get()
  list(@Req() req: AuthedRequest, @Query() query: unknown) {
    return this.service.list(req.user!, query);
  }

  @AnyLoggedInUser()
  @Post()
  upload(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.service.upload(req.user!, actorOf(req), body);
  }

  @AnyLoggedInUser()
  @Get(":id/file")
  async file(@Req() req: AuthedRequest, @Param("id") id: string, @Res() res: Response) {
    const { buffer, mimeType, fileName } = await this.service.readFile(req.user!, parse(z.uuid(), id));
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${fileName.replace(/"/g, "")}"`);
    res.send(buffer);
  }

  @AnyLoggedInUser()
  @Post(":id/remove")
  @HttpCode(204)
  async remove(@Req() req: AuthedRequest, @Param("id") id: string, @Body() body: unknown) {
    await this.service.remove(req.user!, actorOf(req), parse(z.uuid(), id), body);
  }
}
