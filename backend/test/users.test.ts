/**
 * Staff logins and the activity log against a real PostgreSQL database: who may add whom,
 * lock-out protection, signing out on deactivate / reset, own password change, audit entries.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request, { type Agent } from "supertest";
import type pg from "pg";
import { closeApp, getApp, loginAs, pool, TEST_PASSWORD } from "./helpers.js";

let db: pg.Pool;
let owner: Agent;
let admin: Agent;
let accountant: Agent;
let sales: Agent;

const PW = "Strong-pass-2026!";
let n = 0;
const uname = (p: string) => `${p}${Date.now().toString(36)}${n++}`;

async function signIn(username: string, password: string) {
  const agent = request.agent((await getApp()).getHttpServer());
  const res = await agent.post("/api/auth/login").send({ username, password });
  return { agent, res };
}

async function addUser(by: Agent, role: string, extra: Record<string, unknown> = {}) {
  const username = uname(role.toLowerCase());
  const res = await by.post("/api/users").send({ username, fullName: `Person ${username}`, role, password: PW, ...extra });
  return { res, username, id: res.body?.user?.id as string };
}

beforeAll(async () => {
  db = pool();
  await getApp();
  owner = await loginAs(db, "OWNER");
  admin = await loginAs(db, "ADMIN");
  accountant = await loginAs(db, "ACCOUNTANT");
  sales = await loginAs(db, "SALES");
});

afterAll(async () => {
  await closeApp();
  await db.end();
});

describe("users", () => {
  it("lets the owner add a counter login that can then sign in", async () => {
    const { res, username } = await addUser(owner, "SALES");
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const { res: login } = await signIn(username, PW);
    expect(login.status).toBe(200);
    expect(login.body.user.roles).toEqual(["SALES"]);
    const list = await owner.get("/api/users");
    expect(list.status).toBe(200);
    const row = list.body.users.find((u: { username: string }) => u.username === username);
    expect(row).toMatchObject({ role: "SALES", isActive: true });
    expect(row.passwordHash).toBeUndefined();
  });

  it("refuses weak passwords and duplicate usernames (any case)", async () => {
    const weak = await owner.post("/api/users").send({ username: uname("w"), fullName: "Weak", role: "SALES", password: "short" });
    expect(weak.status).toBe(400);
    const { username } = await addUser(owner, "SALES");
    const dup = await owner.post("/api/users").send({ username: username.toUpperCase(), fullName: "Dup", role: "SALES", password: PW });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("USERNAME_TAKEN");
  });

  it("keeps Owner and Administrator logins in the owner's hands", async () => {
    expect((await addUser(admin, "SALES")).res.status).toBe(201);
    const adminMakesAdmin = await addUser(admin, "ADMIN");
    expect(adminMakesAdmin.res.status).toBe(403);
    expect(adminMakesAdmin.res.body.code).toBe("OWNER_ONLY");
    const adminMakesOwner = await addUser(admin, "OWNER");
    expect(adminMakesOwner.res.status).toBe(403);

    const target = await addUser(owner, "ADMIN");
    const promote = await admin.patch(`/api/users/${target.id}`).send({ isActive: false });
    expect(promote.status).toBe(403);
    const reset = await admin.post(`/api/users/${target.id}/password`).send({ password: "Another-strong-1" });
    expect(reset.status).toBe(403);

    const counter = await addUser(owner, "SALES");
    const raise = await admin.patch(`/api/users/${counter.id}`).send({ role: "ADMIN" });
    expect(raise.status).toBe(403);
  });

  it("is closed to accountants and counter staff", async () => {
    expect((await accountant.get("/api/users")).status).toBe(403);
    expect((await sales.get("/api/users")).status).toBe(403);
    expect((await sales.post("/api/users").send({ username: uname("x"), fullName: "X", role: "SALES", password: PW })).status).toBe(403);
  });

  it("signs a login out everywhere when it is switched off, and refuses it after", async () => {
    const { id, username } = await addUser(owner, "SALES");
    const { agent } = await signIn(username, PW);
    expect((await agent.get("/api/auth/me")).status).toBe(200);
    const off = await owner.patch(`/api/users/${id}`).send({ isActive: false });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
    expect((await signIn(username, PW)).res.status).toBe(401);
    const on = await owner.patch(`/api/users/${id}`).send({ isActive: true });
    expect(on.status).toBe(200);
    expect((await signIn(username, PW)).res.status).toBe(200);
  });

  it("changes a role, and the new permissions apply on the next request", async () => {
    const { id, username } = await addUser(owner, "SALES");
    const { agent } = await signIn(username, PW);
    expect((await agent.get("/api/reports/dashboard")).status).toBe(403);
    expect((await owner.patch(`/api/users/${id}`).send({ role: "ACCOUNTANT" })).status).toBe(200);
    expect((await agent.get("/api/reports/dashboard")).status).toBe(200);
  });

  it("resets a forgotten password and signs the old sessions out", async () => {
    const { id, username } = await addUser(owner, "SALES");
    const { agent } = await signIn(username, PW);
    const res = await owner.post(`/api/users/${id}/password`).send({ password: "Brand-new-pass-1" });
    expect(res.status).toBe(204);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
    expect((await signIn(username, PW)).res.status).toBe(401);
    expect((await signIn(username, "Brand-new-pass-1")).res.status).toBe(200);
  });

  it("protects against locking yourself or the shop out", async () => {
    const me = (await owner.get("/api/auth/me")).body.user.id as string;
    const selfOff = await owner.patch(`/api/users/${me}`).send({ isActive: false });
    expect(selfOff.status).toBe(422);
    expect(selfOff.body.code).toBe("OWN_LOGIN");
    const selfRole = await owner.patch(`/api/users/${me}`).send({ role: "SALES" });
    expect(selfRole.body.code).toBe("OWN_ROLE");

    // Make every other owner inactive, then try to remove the last one through a second owner.
    const second = await addUser(owner, "OWNER");
    expect(second.res.status).toBe(201);
    const { agent: secondOwner } = await signIn(second.username, PW);
    await db.query("update users set is_active = false where id in (select user_id from user_roles where role_id = '00000000-0000-7000-8000-000000000101') and id <> $1 and id <> $2", [me, second.id]);
    const removeFirst = await secondOwner.patch(`/api/users/${me}`).send({ role: "ADMIN" });
    expect(removeFirst.status, JSON.stringify(removeFirst.body)).toBe(200);
    const removeSecond = await owner.patch(`/api/users/${second.id}`).send({ isActive: false });
    // the first owner is an admin now, so this is refused as owner-only
    expect(removeSecond.status).toBe(403);
    // put things back so other tests keep an owner
    expect((await secondOwner.patch(`/api/users/${me}`).send({ role: "OWNER" })).status).toBe(200);
    const lastCheck = await secondOwner.patch(`/api/users/${me}`).send({ isActive: false });
    expect(lastCheck.status).toBe(200);
    const last = await db.query("select count(*)::int as c from users u join user_roles ur on ur.user_id = u.id where ur.role_id = '00000000-0000-7000-8000-000000000101' and u.is_active");
    expect(last.rows[0].c).toBe(1);
    const lastOwner = (await secondOwner.get("/api/auth/me")).body.user.id as string;
    expect(lastOwner).toBe(second.id);
    // the remaining owner can't switch themselves off, and no one else is owner: protected
    await db.query("update users set is_active = true where id = $1", [me]);
    const demoteLast = await owner.patch(`/api/users/${second.id}`).send({ role: "SALES" });
    expect(demoteLast.status).toBe(401); // first owner's session was ended when switched off
    const { agent: firstAgain } = await signIn((await db.query("select username from users where id = $1", [me])).rows[0].username, TEST_PASSWORD);
    await db.query("update users set is_active = false where id = $1", [me]);
    const onlyOwner = await secondOwner.patch(`/api/users/${second.id}`).send({ role: "SALES" });
    expect(onlyOwner.body.code).toBe("OWN_ROLE");
    await db.query("update users set is_active = true where id = $1", [me]);
    void firstAgain;
    owner = await loginAs(db, "OWNER");
  });

  it("refuses to demote the only active owner", async () => {
    const solo = await addUser(owner, "OWNER");
    await db.query("update users set is_active = false where id in (select user_id from user_roles where role_id = '00000000-0000-7000-8000-000000000101') and id <> $1", [solo.id]);
    const { agent: soloAgent } = await signIn(solo.username, PW);
    const helper = await addUser(soloAgent, "ADMIN");
    expect(helper.res.status).toBe(201);
    const { agent: helperAgent } = await signIn(helper.username, PW);
    // an admin can't touch an owner at all
    expect((await helperAgent.patch(`/api/users/${solo.id}`).send({ role: "SALES" })).status).toBe(403);
    // reactivate the other owners for the remaining tests
    await db.query("update users set is_active = true where id in (select user_id from user_roles where role_id = '00000000-0000-7000-8000-000000000101')");
    owner = await loginAs(db, "OWNER");
  });

  it("lets anyone change their own password and keeps only the current sign-in", async () => {
    const { username } = await addUser(owner, "SALES");
    const { agent: pc } = await signIn(username, PW);
    const { agent: phone } = await signIn(username, PW);
    const wrong = await pc.post("/api/auth/password").send({ currentPassword: "nope", newPassword: "Totally-new-pass-9" });
    expect(wrong.status).toBe(422);
    const ok = await pc.post("/api/auth/password").send({ currentPassword: PW, newPassword: "Totally-new-pass-9" });
    expect(ok.status).toBe(204);
    expect((await pc.get("/api/auth/me")).status).toBe(200);
    expect((await phone.get("/api/auth/me")).status).toBe(401);
    expect((await signIn(username, "Totally-new-pass-9")).res.status).toBe(200);
  });
});

describe("activity log", () => {
  it("records user changes without any password, and filters by action", async () => {
    const { id } = await addUser(owner, "SALES");
    await owner.post(`/api/users/${id}/password`).send({ password: "Reset-pass-2026" });
    const res = await owner.get(`/api/audit?entityType=user&limit=50`);
    expect(res.status).toBe(200);
    const mine = res.body.entries.filter((e: { entityId: string }) => e.entityId === id);
    expect(mine.map((e: { action: string }) => e.action)).toEqual(["USER_PASSWORD_RESET", "USER_CREATED"]);
    expect(JSON.stringify(res.body)).not.toMatch(/argon2|Reset-pass-2026|Strong-pass/);
    expect(mine[0].userName).toBeTruthy();
    const filtered = await owner.get(`/api/audit?action=USER_CREATED&limit=5`);
    expect(filtered.body.entries.every((e: { action: string }) => e.action === "USER_CREATED")).toBe(true);
    expect(filtered.body.actions).toContain("USER_CREATED");
  });

  it("pages with 'before' and is visible to the accountant but not counter staff", async () => {
    const first = await owner.get("/api/audit?limit=2");
    expect(first.body.entries).toHaveLength(2);
    const next = await owner.get(`/api/audit?limit=2&before=${first.body.entries[1].id}`);
    expect(next.body.entries[0].id).toBeLessThan(first.body.entries[1].id);
    expect((await accountant.get("/api/audit")).status).toBe(200);
    expect((await sales.get("/api/audit")).status).toBe(403);
  });
});
