import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import pg from "pg";
import { hashPassword } from "../src/platform/iam/auth.js";
import { uuidv7 } from "../src/platform/uuid.js";

process.loadEnvFile?.(".env");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

export const ROLE = {
  OWNER: "00000000-0000-7000-8000-000000000101",
  ADMIN: "00000000-0000-7000-8000-000000000102",
  ACCOUNTANT: "00000000-0000-7000-8000-000000000103",
  SALES: "00000000-0000-7000-8000-000000000104",
} as const;
export const CASH_ACCOUNT = "00000000-0000-7000-8000-000000001100";
export const TEST_PASSWORD = `test-${randomUUID()}`;

export const pool = () => new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 2 });

let app: INestApplication | null = null;
export async function getApp(): Promise<INestApplication> {
  if (!app) {
    const { createApp } = await import("../src/app.js");
    app = await createApp({ logger: false });
    await app.init();
  }
  return app;
}
export async function closeApp() {
  await app?.close();
  app = null;
}

/** Creates a throwaway test user with one role (test database only). */
export async function createUser(db: pg.Pool, role: keyof typeof ROLE): Promise<string> {
  const id = uuidv7();
  const username = `${role.toLowerCase()}-${id.slice(-8)}`;
  await db.query("insert into users (id, username, full_name, password_hash) values ($1, $2, $3, $4)", [id, username, `Test ${role}`, await hashPassword(TEST_PASSWORD)]);
  await db.query("insert into user_roles (user_id, role_id) values ($1, $2)", [id, ROLE[role]]);
  return username;
}

/** Logs in and returns a supertest agent that keeps the session cookie. */
export async function loginAs(db: pg.Pool, role: keyof typeof ROLE) {
  const username = await createUser(db, role);
  const agent = request.agent((await getApp()).getHttpServer());
  const res = await agent.post("/api/auth/login").send({ username, password: TEST_PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

export const key = () => randomUUID();
