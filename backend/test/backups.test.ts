/**
 * Database backups against real PostgreSQL + pg_dump: manual run, extra copy folder,
 * graceful handling of missing USB folder, download, settings and permissions.
 */
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Agent } from "supertest";
import type pg from "pg";
import { closeApp, getApp, loginAs, pool } from "./helpers.js";

let db: pg.Pool;
let owner: Agent;
let sales: Agent;
let localDir: string;
let usbDir: string;

beforeAll(async () => {
  localDir = mkdtempSync(path.join(tmpdir(), "ibms-bkp-local-"));
  usbDir = mkdtempSync(path.join(tmpdir(), "ibms-bkp-usb-"));
  process.env.BACKUP_DIR = localDir;
  db = pool();
  await getApp();
  owner = await loginAs(db, "OWNER");
  sales = await loginAs(db, "SALES");
});

afterAll(async () => {
  await closeApp();
  await db.end();
  delete process.env.BACKUP_DIR;
  rmSync(localDir, { recursive: true, force: true });
  rmSync(usbDir, { recursive: true, force: true });
});

describe("backups", () => {
  it("runs a real pg_dump, copies to extra folder, records missing USB folder without failing, and serves download", async () => {
    expect((await sales.get("/api/backups")).status).toBe(403);
    expect((await sales.post("/api/backups/run").send({})).status).toBe(403);

    const missingDir = path.join(tmpdir(), "ibms-nonexistent-usb-99999");
    const save = await owner.patch("/api/backups/settings").send({
      extraDirs: [usbDir, missingDir],
      keepDays: 14,
      scheduleHour: 22,
    });
    expect(save.status, JSON.stringify(save.body)).toBe(200);
    expect(save.body.settings.extraDirs).toEqual([usbDir, missingDir]);

    const runRes = await owner.post("/api/backups/run").send({});
    expect(runRes.status, JSON.stringify(runRes.body)).toBe(201);
    const run = runRes.body.run as { id: string; fileName: string; sizeBytes: number; sha256: string; copies: Array<{ target: string; ok: boolean }> };
    expect(run.sizeBytes).toBeGreaterThan(100);
    expect(run.sha256).toHaveLength(64);
    expect(existsSync(path.join(localDir, run.fileName))).toBe(true);
    expect(existsSync(path.join(usbDir, run.fileName))).toBe(true);
    expect(run.copies.find((c) => c.target === usbDir)?.ok).toBe(true);
    expect(run.copies.find((c) => c.target === missingDir)?.ok).toBe(false);

    const status = await owner.get("/api/backups");
    expect(status.status).toBe(200);
    expect(status.body.healthy).toBe(true);
    expect(status.body.runs[0].id).toBe(run.id);

    const dl = await owner.get(`/api/backups/${run.id}/download`);
    expect(dl.status).toBe(200);
    expect(dl.body.length).toBe(run.sizeBytes);
  });
});
