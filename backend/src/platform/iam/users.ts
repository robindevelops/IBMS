import { Body, Controller, Get, HttpCode, Injectable, Param, Patch, Post, Query, Req } from "@nestjs/common";
import { verify } from "@node-rs/argon2";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db, type Tx } from "../database/database.module.js";
import { auditLogs, permissions, rolePermissions, roles, sessions, userRoles, users } from "../database/schema/index.js";
import { AppError, notFound, parse } from "../http/errors.js";
import { AuditService, type Actor } from "../platform-services.js";
import { uuidv7 } from "../uuid.js";
import { actorOf, AnyLoggedInUser, hashPassword, hashToken, passwordSchema, RequirePermission, SESSION_COOKIE, type AuthedRequest, type SessionUser } from "./auth.js";

/**
 * Staff logins: add people, give each one role, switch a login off, reset a password,
 * and the activity log of who did what.
 *
 * Rules (security plan):
 * - Only the Owner may create, change or reset an Owner or Administrator login, or give those roles.
 * - Nobody can change their own role or switch themselves off (no accidental lock-out).
 * - There is always at least one active Owner.
 * - Switching a login off or resetting its password signs it out everywhere.
 * - Logins are never deleted, so the activity log always knows who did what.
 */

export const ROLE_IDS = {
  OWNER: "00000000-0000-7000-8000-000000000101",
  ADMIN: "00000000-0000-7000-8000-000000000102",
  ACCOUNTANT: "00000000-0000-7000-8000-000000000103",
  SALES: "00000000-0000-7000-8000-000000000104",
} as const;
export type RoleCode = keyof typeof ROLE_IDS;
const ROLE_CODES = Object.keys(ROLE_IDS) as [RoleCode, ...RoleCode[]];
const PROTECTED_ROLES: ReadonlySet<string> = new Set(["OWNER", "ADMIN"]);

const usernameSchema = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters")
  .max(40)
  .regex(/^[A-Za-z0-9._-]+$/, "Use only letters, numbers, dot, dash or underscore (no spaces)");
const fullNameSchema = z.string().trim().min(2, "Write the person's name").max(100);

const createSchema = z.object({ username: usernameSchema, fullName: fullNameSchema, role: z.enum(ROLE_CODES), password: passwordSchema });
const updateSchema = z
  .object({ fullName: fullNameSchema.optional(), role: z.enum(ROLE_CODES).optional(), isActive: z.boolean().optional() })
  .refine((v) => v.fullName !== undefined || v.role !== undefined || v.isActive !== undefined, "Nothing to change");
const resetSchema = z.object({ password: passwordSchema });
const changeOwnSchema = z.object({ currentPassword: z.string().min(1, "Enter your current password").max(200), newPassword: passwordSchema });

const auditQuerySchema = z.object({
  userId: z.uuid().optional(),
  entityType: z.string().trim().max(60).optional(),
  action: z.string().trim().max(60).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** Older than this entry id (for "load more") */
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export interface UserRow {
  id: string;
  username: string;
  fullName: string;
  role: RoleCode | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  activeSessions: number;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<UserRow[]> {
    const rows = await this.db.execute<{
      id: string;
      username: string;
      full_name: string;
      role: string | null;
      is_active: boolean;
      last_login_at: Date | null;
      created_at: Date;
      active_sessions: number;
    }>(sql`
      select u.id, u.username, u.full_name, u.is_active, u.last_login_at, u.created_at,
             (select r.code from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id
               order by case r.code when 'OWNER' then 1 when 'ADMIN' then 2 when 'ACCOUNTANT' then 3 else 4 end limit 1) as role,
             (select count(*)::int from sessions s where s.user_id = u.id and s.revoked_at is null and s.expires_at > now()) as active_sessions
        from users u
       order by u.is_active desc, u.full_name`);
    return rows.rows.map((r) => ({
      id: r.id,
      username: r.username,
      fullName: r.full_name,
      role: (r.role as RoleCode | null) ?? null,
      isActive: r.is_active,
      lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
      activeSessions: Number(r.active_sessions),
    }));
  }

  /** The four roles and what each may do, for the "what can each role do" table. */
  async roles() {
    const rows = await this.db
      .select({ code: roles.code, name: roles.name, permission: permissions.code, description: permissions.description })
      .from(roles)
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .leftJoin(permissions, eq(permissions.code, rolePermissions.permissionCode));
    const all = await this.db.select().from(permissions).orderBy(permissions.code);
    const byRole = new Map<string, { code: string; name: string; permissions: string[] }>();
    for (const r of rows) {
      const entry = byRole.get(r.code) ?? { code: r.code, name: r.name, permissions: [] };
      if (r.permission) entry.permissions.push(r.permission);
      byRole.set(r.code, entry);
    }
    const order = ROLE_CODES as readonly string[];
    return {
      roles: [...byRole.values()].map((r) => ({ ...r, permissions: r.permissions.sort() })).sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)),
      permissions: all,
    };
  }

  private async roleOf(tx: Db | Tx, userId: string): Promise<RoleCode | null> {
    const rows = await tx.select({ code: roles.code }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, userId));
    const codes = rows.map((r) => r.code);
    return (ROLE_CODES.find((c) => codes.includes(c)) as RoleCode | undefined) ?? null;
  }

  private assertMayTouch(actor: SessionUser, roleInvolved: string | null) {
    if (roleInvolved && PROTECTED_ROLES.has(roleInvolved) && !actor.roles.includes("OWNER")) {
      throw new AppError(403, "OWNER_ONLY", "Only the Owner can add or change Owner and Administrator logins");
    }
  }

  /** Other active Owners besides this user. Locks them so two changes can't both remove the last one. */
  private async otherActiveOwners(tx: Tx, userId: string): Promise<number> {
    const rows = await tx.execute<{ id: string }>(sql`
      select u.id from users u join user_roles ur on ur.user_id = u.id
       where ur.role_id = ${ROLE_IDS.OWNER} and u.is_active and u.id <> ${userId}
       for update of u`);
    return rows.rows.length;
  }

  async create(actorUser: SessionUser, actor: Actor, body: unknown) {
    const input = parse(createSchema, body);
    this.assertMayTouch(actorUser, input.role);
    const passwordHash = await hashPassword(input.password);
    return this.db.transaction(async (tx) => {
      const [taken] = await tx.select({ id: users.id }).from(users).where(eq(sql`lower(${users.username})`, input.username.toLowerCase()));
      if (taken) throw new AppError(409, "USERNAME_TAKEN", `The username "${input.username}" is already used. Choose another.`);
      const id = uuidv7();
      await tx.insert(users).values({ id, username: input.username, fullName: input.fullName, passwordHash });
      await tx.insert(userRoles).values({ userId: id, roleId: ROLE_IDS[input.role] });
      await this.audit.log(tx, actor, "USER_CREATED", "user", id, { username: input.username, fullName: input.fullName, role: input.role });
      return { user: { id, username: input.username, fullName: input.fullName, role: input.role, isActive: true } };
    });
  }

  async update(actorUser: SessionUser, actor: Actor, id: string, body: unknown) {
    const input = parse(updateSchema, body);
    return this.db.transaction(async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, id)).for("update");
      if (!u) throw notFound("User");
      const currentRole = await this.roleOf(tx, id);
      this.assertMayTouch(actorUser, currentRole);
      if (input.role) this.assertMayTouch(actorUser, input.role);
      const self = id === actorUser.id;
      if (self && input.role !== undefined && input.role !== currentRole) throw new AppError(422, "OWN_ROLE", "You can't change your own role. Ask another Owner.");
      if (self && input.isActive === false) throw new AppError(422, "OWN_LOGIN", "You can't switch off your own login.");

      const losesOwner = currentRole === "OWNER" && u.isActive && ((input.role !== undefined && input.role !== "OWNER") || input.isActive === false);
      if (losesOwner && (await this.otherActiveOwners(tx, id)) === 0) {
        throw new AppError(422, "LAST_OWNER", "This is the only active Owner login. Make someone else Owner first.");
      }

      const before = { fullName: u.fullName, role: currentRole, isActive: u.isActive };
      const after = { fullName: input.fullName ?? u.fullName, role: input.role ?? currentRole, isActive: input.isActive ?? u.isActive };
      await tx.update(users).set({ fullName: after.fullName, isActive: after.isActive, updatedAt: new Date() }).where(eq(users.id, id));
      if (input.role && input.role !== currentRole) {
        await tx.delete(userRoles).where(eq(userRoles.userId, id));
        await tx.insert(userRoles).values({ userId: id, roleId: ROLE_IDS[input.role] });
      }
      if (u.isActive && !after.isActive) {
        await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      }
      const action = before.isActive && !after.isActive ? "USER_DEACTIVATED" : !before.isActive && after.isActive ? "USER_REACTIVATED" : "USER_UPDATED";
      await this.audit.log(tx, actor, action, "user", id, after, before);
      return { user: { id, username: u.username, ...after } };
    });
  }

  async resetPassword(actorUser: SessionUser, actor: Actor, id: string, body: unknown) {
    const input = parse(resetSchema, body);
    const passwordHash = await hashPassword(input.password);
    await this.db.transaction(async (tx) => {
      const [u] = await tx.select({ id: users.id, username: users.username }).from(users).where(eq(users.id, id)).for("update");
      if (!u) throw notFound("User");
      this.assertMayTouch(actorUser, await this.roleOf(tx, id));
      await tx.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, id));
      await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      await this.audit.log(tx, actor, "USER_PASSWORD_RESET", "user", id, { username: u.username });
    });
  }

  /** Change your own password. Your other sign-ins (other PCs, phones) are signed out. */
  async changeOwnPassword(actor: Actor, currentToken: string | undefined, body: unknown) {
    const input = parse(changeOwnSchema, body);
    const [u] = await this.db.select().from(users).where(eq(users.id, actor.userId));
    if (!u) throw notFound("User");
    const ok = u.passwordHash.startsWith("$argon2") && (await verify(u.passwordHash, input.currentPassword));
    if (!ok) throw new AppError(422, "WRONG_PASSWORD", "Your current password is not correct");
    if (input.currentPassword === input.newPassword) throw new AppError(422, "SAME_PASSWORD", "Choose a new password different from the current one");
    const passwordHash = await hashPassword(input.newPassword);
    const keep = currentToken ? hashToken(currentToken) : "";
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, u.id));
      await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(sessions.userId, u.id), isNull(sessions.revokedAt), ne(sessions.id, keep)));
      await this.audit.log(tx, actor, "PASSWORD_CHANGED", "user", u.id, { username: u.username });
    });
  }

  /** The activity log, newest first. Passwords and hashes are never written to it. */
  async auditLog(query: unknown) {
    const q = parse(auditQuerySchema, query);
    const conds = [sql`true`];
    if (q.userId) conds.push(sql`a.user_id = ${q.userId}`);
    if (q.entityType) conds.push(sql`a.entity_type = ${q.entityType}`);
    if (q.action) conds.push(sql`a.action = ${q.action}`);
    if (q.from) conds.push(sql`a.at >= (${q.from}::date)::timestamp at time zone 'Asia/Karachi'`);
    if (q.to) conds.push(sql`a.at < ((${q.to}::date + 1)::timestamp at time zone 'Asia/Karachi')`);
    if (q.before) conds.push(sql`a.id < ${q.before}`);
    const rows = await this.db.execute<{
      id: number;
      at: Date;
      user_id: string | null;
      user_name: string | null;
      username: string | null;
      action: string;
      entity_type: string;
      entity_id: string | null;
      before: unknown;
      after: unknown;
      ip: string | null;
    }>(sql`
      select a.id, a.at, a.user_id, u.full_name as user_name, u.username, a.action, a.entity_type, a.entity_id, a.before, a.after, host(a.ip) as ip
        from audit_logs a left join users u on u.id = a.user_id
       where ${sql.join(conds, sql` and `)}
       order by a.id desc
       limit ${q.limit + 1}`);
    const more = rows.rows.length > q.limit;
    const entries = rows.rows.slice(0, q.limit).map((r) => ({
      id: Number(r.id),
      at: new Date(r.at).toISOString(),
      userId: r.user_id,
      userName: r.user_name,
      username: r.username,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      before: r.before ?? null,
      after: r.after ?? null,
      ip: r.ip,
    }));
    const actions = await this.db.selectDistinct({ action: auditLogs.action }).from(auditLogs).orderBy(auditLogs.action);
    return { entries, more, actions: actions.map((a) => a.action) };
  }
}

@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @RequirePermission("users.manage")
  @Get()
  async list() {
    return { users: await this.users.list() };
  }

  @RequirePermission("users.manage")
  @Get("roles")
  roles() {
    return this.users.roles();
  }

  @RequirePermission("users.manage")
  @Post()
  create(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.users.create(req.user!, actorOf(req), body);
  }

  @RequirePermission("users.manage")
  @Patch(":id")
  update(@Req() req: AuthedRequest, @Param("id") id: string, @Body() body: unknown) {
    return this.users.update(req.user!, actorOf(req), parse(z.uuid(), id), body);
  }

  @RequirePermission("users.manage")
  @Post(":id/password")
  @HttpCode(204)
  async reset(@Req() req: AuthedRequest, @Param("id") id: string, @Body() body: unknown) {
    await this.users.resetPassword(req.user!, actorOf(req), parse(z.uuid(), id), body);
  }
}

@Controller("auth")
export class MyAccountController {
  constructor(private readonly users: UsersService) {}

  @AnyLoggedInUser()
  @Post("password")
  @HttpCode(204)
  async changePassword(@Req() req: AuthedRequest, @Body() body: unknown) {
    const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    await this.users.changeOwnPassword(actorOf(req), token, body);
  }
}

@Controller("audit")
export class AuditController {
  constructor(private readonly users: UsersService) {}

  @RequirePermission("audit.view")
  @Get()
  list(@Query() query: unknown) {
    return this.users.auditLog(query);
  }
}
