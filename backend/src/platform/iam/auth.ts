import { createHash, randomBytes } from "node:crypto";
import { Body, Controller, Get, HttpCode, Injectable, Post, Req, Res, SetMetadata, type CanActivate, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { hash, verify } from "@node-rs/argon2";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Request, Response } from "express";
import { z } from "zod";
import { InjectDb, type Db } from "../database/database.module.js";
import { permissions, rolePermissions, roles, sessions, userRoles, users } from "../database/schema/index.js";
import { AppError, parse } from "../http/errors.js";
import type { Actor } from "../platform-services.js";

/** Every permission the API checks. Must match the rows seeded in 0002_reference_data.sql. */
export const PERMISSIONS = [
  "customers.view",
  "customers.manage",
  "customers.opening_balance",
  "bills.view",
  "bills.create",
  "bills.cancel",
  "bills.edit",
  "products.view",
  "products.manage",
  "payments.view",
  "payments.create",
  "payments.reverse",
  "accounts.view",
  "accounts.manage",
  "users.manage",
  "audit.view",
  "daybook.view",
  "daybook.create",
  "daybook.cancel",
  "employees.view",
  "employees.manage",
  "employees.pay",
  "employees.reverse",
  "attachments.remove",
  "backups.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const PERMISSION_KEY = "ibms:permission";
const PUBLIC_KEY = "ibms:public";

/** Declares the permission an endpoint needs. Endpoints without one are refused (deny by default). */
export const RequirePermission = (p: Permission) => SetMetadata(PERMISSION_KEY, p);
/** Marks an endpoint as open without a login (only login itself). */
export const Public = () => SetMetadata(PUBLIC_KEY, true);

export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  roles: string[];
  permissions: string[];
}

export type AuthedRequest = Request & { user?: SessionUser; requestId?: string };

export function actorOf(req: AuthedRequest): Actor {
  if (!req.user) throw new AppError(401, "UNAUTHENTICATED", "Please log in");
  return { userId: req.user.id, ip: req.ip ?? null, requestId: req.requestId ?? null };
}

export const SESSION_COOKIE = "ibms_session";
const IDLE_MS = 8 * 60 * 60 * 1000; // security plan: 8 h idle on counter PCs
const ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** argon2id with the library's recommended defaults. */
export const hashPassword = (password: string) => hash(password, { algorithm: 2 });

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(200)
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), "This password is too common");
const COMMON_PASSWORDS = new Set(["1234567890", "password123", "qwertyuiop", "pakistan123", "ittehad123", "admin12345", "0123456789", "password1234"]);

/** Simple in-process brute-force brake: 5 failures per username+IP in 15 minutes. One API process (monolith) makes this sufficient for now. */
class LoginThrottle {
  private failures = new Map<string, number[]>();
  private readonly windowMs = 15 * 60 * 1000;
  private readonly max = 5;
  blocked(key: string): boolean {
    const now = Date.now();
    const recent = (this.failures.get(key) ?? []).filter((t) => now - t < this.windowMs);
    this.failures.set(key, recent);
    return recent.length >= this.max;
  }
  fail(key: string) {
    this.failures.set(key, [...(this.failures.get(key) ?? []), Date.now()]);
  }
  clear(key: string) {
    this.failures.delete(key);
  }
}

@Injectable()
export class AuthService {
  private readonly throttle = new LoginThrottle();
  constructor(@InjectDb() private readonly db: Db) {}

  async login(username: string, password: string, meta: { ip?: string; userAgent?: string }): Promise<{ token: string; user: SessionUser }> {
    const key = `${username.toLowerCase()}|${meta.ip ?? ""}`;
    if (this.throttle.blocked(key)) throw new AppError(429, "TOO_MANY_ATTEMPTS", "Too many failed logins. Wait 15 minutes and try again.");
    const [u] = await this.db.select().from(users).where(eq(sql`lower(${users.username})`, username.toLowerCase()));
    const ok = u && u.isActive && u.passwordHash.startsWith("$argon2") ? await verify(u.passwordHash, password) : false;
    if (!u || !ok) {
      this.throttle.fail(key);
      throw new AppError(401, "INVALID_LOGIN", "Wrong username or password");
    }
    this.throttle.clear(key);
    const token = randomBytes(32).toString("base64url"); // 256-bit
    const now = Date.now();
    await this.db.insert(sessions).values({
      id: hashToken(token),
      userId: u.id,
      expiresAt: new Date(now + ABSOLUTE_MS),
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    });
    await this.db.update(users).set({ lastLoginAt: new Date(now) }).where(eq(users.id, u.id));
    return { token, user: await this.loadUser(u.id) };
  }

  async logout(token: string): Promise<void> {
    await this.db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, hashToken(token)));
  }

  /** Resolves a cookie token to a user, enforcing idle and absolute timeouts. */
  async resolve(token: string): Promise<SessionUser | null> {
    const now = new Date();
    const [s] = await this.db
      .select()
      .from(sessions)
      .where(and(eq(sessions.id, hashToken(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)));
    if (!s) return null;
    if (now.getTime() - s.lastSeenAt.getTime() > IDLE_MS) {
      await this.db.update(sessions).set({ revokedAt: now }).where(eq(sessions.id, s.id));
      return null;
    }
    await this.db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, s.id));
    const user = await this.loadUser(s.userId);
    return user;
  }

  async loadUser(userId: string): Promise<SessionUser> {
    const [u] = await this.db.select().from(users).where(eq(users.id, userId));
    if (!u || !u.isActive) throw new AppError(401, "UNAUTHENTICATED", "Please log in");
    const rows = await this.db
      .select({ role: roles.code, permission: permissions.code })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .innerJoin(permissions, eq(permissions.code, rolePermissions.permissionCode))
      .where(eq(userRoles.userId, userId));
    return {
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      roles: [...new Set(rows.map((r) => r.role))],
      permissions: [...new Set(rows.map((r) => r.permission))].sort(),
    };
  }
}

/** Global guard: authenticates every request and checks the declared permission. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    const user = token ? await this.auth.resolve(token) : null;
    if (!user) throw new AppError(401, "UNAUTHENTICATED", "Please log in");
    req.user = user;
    const needed = this.reflector.getAllAndOverride<Permission | "any-user" | undefined>(PERMISSION_KEY, targets);
    if (!needed) throw new AppError(403, "FORBIDDEN", "This action is not available");
    if (needed !== "any-user" && !user.permissions.includes(needed)) throw new AppError(403, "FORBIDDEN", "You do not have permission for this action");
    return true;
  }
}

/** For endpoints every logged-in user may use (e.g. /me, logout). */
export const AnyLoggedInUser = () => SetMetadata(PERMISSION_KEY, "any-user");

const loginSchema = z.object({ username: z.string().trim().min(1).max(100), password: z.string().min(1).max(200) });

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { username, password } = parse(loginSchema, body);
    const { token, user } = await this.auth.login(username, password, { ip: req.ip, userAgent: req.get("user-agent") });
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: ABSOLUTE_MS,
    });
    return { user };
  }

  @AnyLoggedInUser()
  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    if (token) await this.auth.logout(token);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
  }

  @AnyLoggedInUser()
  @Get("me")
  me(@Req() req: AuthedRequest) {
    return { user: req.user };
  }
}
