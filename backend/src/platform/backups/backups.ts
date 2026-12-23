import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { access, copyFile, mkdir, readdir, readFile, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { Body, Controller, Get, Injectable, Param, Patch, Post, Req, Res, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import type { Response } from "express";
import { z } from "zod";
import { InjectDb, type Db } from "../database/database.module.js";
import { appSettings, backupRuns, users } from "../database/schema/index.js";
import { AppError, notFound, parse } from "../http/errors.js";
import { actorOf, RequirePermission, type AuthedRequest } from "../iam/auth.js";
import { AuditService, type Actor } from "../platform-services.js";
import { uuidv7 } from "../uuid.js";

const execFileAsync = promisify(execFile);

const SETTINGS_KEY = "backups";
const DEFAULT_SETTINGS = { extraDirs: [] as string[], keepDays: 30, scheduleHour: 21 };

export interface BackupSettings {
  extraDirs: string[];
  keepDays: number;
  scheduleHour: number;
}

export interface BackupCopyResult {
  target: string;
  ok: boolean;
  error?: string;
}

const settingsSchema = z.object({
  extraDirs: z
    .array(z.string().trim().min(1).max(300))
    .max(5, "At most 5 extra backup folders")
    .transform((list) => [...new Set(list)]),
  keepDays: z.coerce.number().int().min(7).max(365),
  scheduleHour: z.coerce.number().int().min(0).max(23),
});

function localBackupDir(): string {
  return path.resolve(process.env.BACKUP_DIR || path.join(process.cwd(), "..", "backups"));
}

async function resolvePgDump(): Promise<string> {
  if (process.env.PG_DUMP_BIN) return process.env.PG_DUMP_BIN;
  const macCandidates = [
    "/Applications/Postgres.app/Contents/Versions/17/bin/pg_dump",
    "/Applications/Postgres.app/Contents/Versions/16/bin/pg_dump",
    "/opt/homebrew/bin/pg_dump",
    "/usr/local/bin/pg_dump",
  ];
  for (const bin of macCandidates) {
    try {
      await access(bin, fsConstants.X_OK);
      return bin;
    } catch {
      // try next
    }
  }
  return "pg_dump";
}

function pktParts(d: Date): { date: string; hour: number; stamp: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  const hour = Number(get("hour")) % 24;
  const stamp = `${get("year")}${get("month")}${get("day")}-${get("hour")}${get("minute")}${get("second")}`;
  return { date, hour, stamp };
}

@Injectable()
export class BackupsService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    if (process.env.VITEST || process.env.NODE_ENV === "test") return;
    // Check every 15 minutes if today's automatic backup is due.
    this.timer = setInterval(() => {
      void this.maybeRunScheduled();
    }, 15 * 60 * 1000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async getSettings(): Promise<BackupSettings> {
    const [row] = await this.db.select().from(appSettings).where(eq(appSettings.key, SETTINGS_KEY));
    if (!row || typeof row.value !== "object" || row.value === null) return { ...DEFAULT_SETTINGS };
    const v = row.value as Partial<BackupSettings>;
    return {
      extraDirs: Array.isArray(v.extraDirs) ? v.extraDirs.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : [],
      keepDays: typeof v.keepDays === "number" ? v.keepDays : DEFAULT_SETTINGS.keepDays,
      scheduleHour: typeof v.scheduleHour === "number" ? v.scheduleHour : DEFAULT_SETTINGS.scheduleHour,
    };
  }

  async updateSettings(actor: Actor, body: unknown): Promise<BackupSettings> {
    const next = parse(settingsSchema, body);
    const before = await this.getSettings();
    await this.db.transaction(async (tx) => {
      await tx
        .insert(appSettings)
        .values({ key: SETTINGS_KEY, value: next, updatedAt: new Date(), updatedBy: actor.userId })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value: next, updatedAt: new Date(), updatedBy: actor.userId },
        });
      await this.audit.log(tx, actor, "BACKUP_SETTINGS_UPDATED", "backup", null, next, before);
    });
    return next;
  }

  async status() {
    const settings = await this.getSettings();
    const rows = await this.db
      .select({
        id: backupRuns.id,
        trigger: backupRuns.trigger,
        status: backupRuns.status,
        startedAt: backupRuns.startedAt,
        finishedAt: backupRuns.finishedAt,
        fileName: backupRuns.fileName,
        sizeBytes: backupRuns.sizeBytes,
        sha256: backupRuns.sha256,
        copies: backupRuns.copies,
        error: backupRuns.error,
        requestedByName: users.fullName,
      })
      .from(backupRuns)
      .leftJoin(users, eq(users.id, backupRuns.requestedBy))
      .orderBy(desc(backupRuns.startedAt))
      .limit(30);

    const runs = rows.map((r) => ({
      id: r.id,
      trigger: r.trigger as "AUTO" | "MANUAL",
      status: r.status as "RUNNING" | "OK" | "FAILED",
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null,
      fileName: r.fileName,
      sizeBytes: r.sizeBytes !== null ? Number(r.sizeBytes) : null,
      sha256: r.sha256,
      copies: Array.isArray(r.copies) ? (r.copies as BackupCopyResult[]) : [],
      error: r.error,
      requestedByName: r.requestedByName ?? null,
    }));

    const lastOk = runs.find((r) => r.status === "OK") ?? null;
    const lastRun = runs[0] ?? null;
    const staleHours = lastOk?.finishedAt ? Math.round(((Date.now() - new Date(lastOk.finishedAt).getTime()) / 3_600_000) * 10) / 10 : null;
    const healthy = staleHours !== null && staleHours <= 36;

    return { healthy, staleHours, lastOk, lastRun, localDir: localBackupDir(), settings, runs };
  }

  private async maybeRunScheduled() {
    if (this.running) return;
    try {
      const settings = await this.getSettings();
      const now = pktParts(new Date());
      if (now.hour < settings.scheduleHour) return;
      const [latestOk] = await this.db
        .select({ startedAt: backupRuns.startedAt })
        .from(backupRuns)
        .where(eq(backupRuns.status, "OK"))
        .orderBy(desc(backupRuns.startedAt))
        .limit(1);
      if (latestOk && pktParts(latestOk.startedAt).date === now.date) return;
      await this.runBackup("AUTO", null);
    } catch {
      // Never crash the API process from the background check
    }
  }

  async runBackup(trigger: "AUTO" | "MANUAL", actor: Actor | null) {
    if (this.running) throw new AppError(409, "BACKUP_RUNNING", "A backup is already running. Wait a moment and refresh.");
    this.running = true;
    const id = uuidv7();
    const startedAt = new Date();
    const settings = await this.getSettings();
    const dir = localBackupDir();
    const { stamp } = pktParts(startedAt);
    const fileName = `ibms-${trigger.toLowerCase()}-${stamp}.dump`;
    const destPath = path.join(dir, fileName);

    await this.db.insert(backupRuns).values({
      id,
      trigger,
      status: "RUNNING",
      startedAt,
      fileName,
      requestedBy: actor?.userId ?? null,
    });

    try {
      const dbUrl = process.env.DATABASE_URL;
      if (!dbUrl) throw new Error("DATABASE_URL is not configured");
      await mkdir(dir, { recursive: true });
      const pgDump = await resolvePgDump();
      await execFileAsync(pgDump, ["--format=custom", "--no-owner", "--file", destPath, dbUrl], { timeout: 120_000 });

      const buf = await readFile(destPath);
      const sizeBytes = buf.length;
      const sha256 = createHash("sha256").update(buf).digest("hex");

      const copies: BackupCopyResult[] = [];
      for (const target of settings.extraDirs) {
        try {
          const resolved = path.resolve(target);
          await access(resolved, fsConstants.W_OK);
          await copyFile(destPath, path.join(resolved, fileName));
          copies.push({ target, ok: true });
        } catch (e) {
          copies.push({ target, ok: false, error: (e as Error).message || "Folder not reachable" });
        }
      }

      await this.pruneOld(dir, settings.keepDays);

      const finishedAt = new Date();
      await this.db.transaction(async (tx) => {
        await tx
          .update(backupRuns)
          .set({ status: "OK", finishedAt, sizeBytes, sha256, copies })
          .where(eq(backupRuns.id, id));
        if (actor) {
          await this.audit.log(tx, actor, "BACKUP_RUN", "backup", id, { trigger, fileName, sizeBytes, copies });
        }
      });

      return {
        run: {
          id,
          trigger,
          status: "OK" as const,
          startedAt: startedAt.toISOString(),
          finishedAt: finishedAt.toISOString(),
          fileName,
          sizeBytes,
          sha256,
          copies,
          error: null,
        },
      };
    } catch (e) {
      const errMsg = (e as Error).message || "Backup failed";
      const finishedAt = new Date();
      await this.db.transaction(async (tx) => {
        await tx.update(backupRuns).set({ status: "FAILED", finishedAt, error: errMsg }).where(eq(backupRuns.id, id));
        if (actor) {
          await this.audit.log(tx, actor, "BACKUP_FAILED", "backup", id, { trigger, error: errMsg });
        }
      });
      throw new AppError(500, "BACKUP_FAILED", `Backup failed: ${errMsg}`);
    } finally {
      this.running = false;
    }
  }

  private async pruneOld(dir: string, keepDays: number) {
    try {
      const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
      const entries = await readdir(dir);
      for (const name of entries) {
        if (!/^ibms-(auto|manual)-\d{8}-\d{6}\.dump$/.test(name)) continue;
        const full = path.join(dir, name);
        const s = await stat(full);
        if (s.mtimeMs < cutoff) await unlink(full);
      }
    } catch {
      // Pruning is best-effort
    }
  }

  async readDump(id: string): Promise<{ buffer: Buffer; fileName: string }> {
    const [row] = await this.db.select().from(backupRuns).where(eq(backupRuns.id, id));
    if (!row || row.status !== "OK" || !row.fileName) throw notFound("Backup");
    const dir = localBackupDir();
    const abs = path.resolve(dir, path.basename(row.fileName));
    if (!abs.startsWith(dir + path.sep)) throw new AppError(500, "STORAGE_ERROR", "Invalid backup path");
    try {
      const buffer = await readFile(abs);
      return { buffer, fileName: path.basename(row.fileName) };
    } catch {
      throw new AppError(404, "FILE_MISSING", "That backup file is no longer in the local backups folder");
    }
  }
}

@Controller("backups")
export class BackupsController {
  constructor(private readonly service: BackupsService) {}

  @RequirePermission("backups.manage")
  @Get()
  status() {
    return this.service.status();
  }

  @RequirePermission("backups.manage")
  @Post("run")
  runNow(@Req() req: AuthedRequest) {
    return this.service.runBackup("MANUAL", actorOf(req));
  }

  @RequirePermission("backups.manage")
  @Patch("settings")
  async saveSettings(@Req() req: AuthedRequest, @Body() body: unknown) {
    return { settings: await this.service.updateSettings(actorOf(req), body) };
  }

  @RequirePermission("backups.manage")
  @Get(":id/download")
  async download(@Param("id") id: string, @Res() res: Response) {
    const { buffer, fileName } = await this.service.readDump(parse(z.uuid(), id));
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.send(buffer);
  }
}
