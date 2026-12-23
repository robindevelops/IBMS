import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, check, index, inet, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Identity, access and platform tables (database design §3.1). */

const audit = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  username: text("username").notNull().unique(),
  fullName: text("full_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  ...audit,
});

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
});

export const permissions = pgTable("permissions", {
  code: text("code").primaryKey(),
  description: text("description").notNull(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "restrict" }),
    permissionCode: text("permission_code").notNull().references(() => permissions.code, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionCode] })],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
);

export const sessions = pgTable("sessions", {
  /** SHA-256 of the random token in the cookie. The token itself is never stored. */
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  ip: inet("ip"),
  userAgent: text("user_agent"),
});

export const auditLogs = pgTable("audit_logs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "restrict" }),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  ip: inet("ip"),
  requestId: uuid("request_id"),
});

export const documentSeries = pgTable(
  "document_series",
  {
    id: uuid("id").primaryKey(),
    docType: text("doc_type").notNull(),
    prefix: text("prefix").notNull(),
    year: integer("year").notNull(),
    nextNumber: integer("next_number").notNull().default(1),
  },
  (t) => [uniqueIndex("document_series_type_year").on(t.docType, t.year)],
);

export const idempotencyKeys = pgTable("idempotency_keys", {
  key: uuid("key").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  endpoint: text("endpoint").notNull(),
  requestHash: text("request_hash").notNull(),
  responseStatus: integer("response_status").notNull(),
  response: jsonb("response").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Files live outside the database (local volume); the hash detects duplicates and tampering.
 * A photo is never deleted: "removing" one hides it, with who, when and why, and the file stays.
 */
export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    storagePath: text("storage_path").notNull(),
    caption: text("caption"),
    uploadedBy: uuid("uploaded_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    removedBy: uuid("removed_by").references(() => users.id, { onDelete: "restrict" }),
    removeReason: text("remove_reason"),
  },
  (t) => [
    index("attachments_entity").on(t.entityType, t.entityId),
    check("attachments_entity_type_chk", sql`${t.entityType} in ('sales_invoice','payment')`),
    check("attachments_mime_chk", sql`${t.mimeType} in ('image/jpeg','image/png','image/webp','application/pdf')`),
    check("attachments_removed_chk", sql`(${t.removedAt} is null and ${t.removedBy} is null and ${t.removeReason} is null) or (${t.removedAt} is not null and ${t.removedBy} is not null and ${t.removeReason} is not null)`),
  ],
);

/** Small owner-editable settings (e.g. where extra backup copies go). */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "restrict" }),
});

/** One row per backup attempt: when, how big, its fingerprint, and where each copy went. */
export const backupRuns = pgTable(
  "backup_runs",
  {
    id: uuid("id").primaryKey(),
    trigger: text("trigger").notNull(),
    status: text("status").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    fileName: text("file_name"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    sha256: text("sha256"),
    copies: jsonb("copies").notNull().default(sql`'[]'::jsonb`),
    error: text("error"),
    requestedBy: uuid("requested_by").references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => [
    index("backup_runs_started").on(t.startedAt),
    check("backup_runs_trigger_chk", sql`${t.trigger} in ('AUTO','MANUAL')`),
    check("backup_runs_status_chk", sql`${t.status} in ('RUNNING','OK','FAILED')`),
  ],
);
