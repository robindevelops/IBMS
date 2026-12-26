"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, DatabaseBackup, Download, FolderPlus, HardDrive, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { api, errorMessage } from "@/lib/api/client";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import type { BackupRun, BackupSettings, BackupStatus } from "@/lib/api/types";
import { Loaded } from "./common";
import { tr } from "@/lib/i18n";

function formatSize(n: number | null): string {
  if (n === null) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatWhen(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function hourLabel(h: number): string {
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${ampm} (PKT)`;
}

/** Compact backup health strip for the Owner/Admin dashboard. */
export function BackupStatusBanner() {
  const canManage = useCan("backups.manage");
  const state = useApi<BackupStatus>(canManage ? "/backups" : null);
  const [busy, setBusy] = useState(false);

  if (!canManage || !state.data) return null;
  const { healthy, lastOk } = state.data;

  const runNow = async () => {
    setBusy(true);
    try {
      await api("/backups/run", { method: "POST" });
      refreshAll();
      toast.success(tr("Backup saved"));
    } catch (e) {
      toast.error(tr("Backup failed"), { description: tr(errorMessage(e)) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={
        healthy
          ? "mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card px-4 py-2.5 text-xs"
          : "mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/50 bg-warning/10 px-4 py-2.5 text-xs"
      }
    >
      <div className="flex items-center gap-2">
        {healthy ? <CheckCircle2 className="size-4 shrink-0 text-success" /> : <AlertTriangle className="size-4 shrink-0 text-warning" />}
        <span>
          {healthy && lastOk ? (
            <>
              <strong className="font-medium">{tr("Backups up to date")}</strong> · {tr("Last backup")}: {formatWhen(lastOk.finishedAt)} ({formatSize(lastOk.sizeBytes)})
            </>
          ) : (
            <>
              <strong className="font-medium">{tr("No recent backup")}</strong> · {lastOk ? `${tr("Last backup")}: ${formatWhen(lastOk.finishedAt)}` : tr("No backup has been taken yet.")}
            </>
          )}
        </span>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <Button type="button" size="sm" variant={healthy ? "ghost" : "default"} className="h-8 flex-1 text-xs sm:h-7 sm:flex-none" disabled={busy} onClick={() => void runNow()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <DatabaseBackup className="size-3.5" />} {tr(busy ? "Backing up…" : "Back up now")}
        </Button>
        <Button asChild size="sm" variant="outline" className="h-8 flex-1 text-xs sm:h-7 sm:flex-none">
          <Link href="/backups">{tr("Backup settings")}</Link>
        </Button>
      </div>
    </div>
  );
}

export function BackupsView() {
  const state = useApi<BackupStatus>("/backups");
  const [running, setRunning] = useState(false);

  const runNow = async () => {
    setRunning(true);
    try {
      const res = await api<{ run: BackupRun }>("/backups/run", { method: "POST" });
      refreshAll();
      const failedCopies = res.run.copies.filter((c) => !c.ok).length;
      toast.success(tr("Backup completed"), {
        description: failedCopies
          ? tr(`Saved locally (${formatSize(res.run.sizeBytes)}). ${failedCopies} extra folder could not be reached.`)
          : tr(`Saved (${formatSize(res.run.sizeBytes)}).`),
      });
    } catch (e) {
      toast.error(tr("Backup failed"), { description: tr(errorMessage(e)) });
    } finally {
      setRunning(false);
    }
  };

  const columns: Column<BackupRun>[] = [
    { id: "when", header: "Started", cell: (r) => <span className="num text-xs">{formatWhen(r.startedAt)}</span> },
    {
      id: "trigger",
      header: "Type",
      cell: (r) => <span className="text-xs">{tr(r.trigger === "AUTO" ? "Automatic" : r.requestedByName ? `Manual (${r.requestedByName})` : "Manual")}</span>,
    },
    {
      id: "status",
      header: "Status",
      cell: (r) => (
        <StatusBadge
          tone={r.status === "OK" ? "success" : r.status === "FAILED" ? "danger" : "warning"}
          label={tr(r.status === "OK" ? "Saved" : r.status === "FAILED" ? "Failed" : "Running")}
        />
      ),
    },
    { id: "size", header: "Size", align: "right", cell: (r) => <span className="num text-xs">{formatSize(r.sizeBytes)}</span> },
    {
      id: "copies",
      header: "Extra copies",
      cell: (r) => {
        if (r.error) return <span className="text-xs text-destructive">{r.error}</span>;
        if (r.copies.length === 0) return <span className="text-xs text-muted-foreground">{tr("Local PC only")}</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {r.copies.map((c) => (
              <StatusBadge
                key={c.target}
                tone={c.ok ? "success" : "warning"}
                label={c.ok ? `✓ ${c.target.split("/").pop() || c.target}` : `✗ ${c.target.split("/").pop() || c.target}`}
              />
            ))}
          </div>
        );
      },
    },
    {
      id: "dl",
      header: "",
      align: "right",
      cell: (r) =>
        r.status === "OK" ? (
          <Button asChild variant="outline" size="sm" className="h-7">
            <a href={`/api/backups/${r.id}/download`} download>
              <Download className="size-3.5" /> {tr("Download")}
            </a>
          </Button>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title={tr("Database Backups")}
        description={tr("Automatic daily backups of your entire khata, bills, payments and cash book. Add a USB drive or Google Drive folder so a copy lives off this computer.")}
        actions={
          <Button size="sm" className="h-8" disabled={running} onClick={() => void runNow()}>
            {running ? <Loader2 className="size-4 animate-spin" /> : <DatabaseBackup className="size-4" />} {tr(running ? "Backing up…" : "Back up now")}
          </Button>
        }
      />
      <Loaded state={state}>
        {(data) => (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatCard
                label={tr("Backup status")}
                value={tr(data.healthy ? "Up to date" : "Needs backup")}
                emphasis={data.healthy ? "success" : "warning"}
                icon={data.healthy ? CheckCircle2 : AlertTriangle}
                hint={data.lastOk ? `${tr("Last")}: ${formatWhen(data.lastOk.finishedAt)}` : tr("Run your first backup")}
              />
              <StatCard
                label={tr("Latest backup size")}
                value={formatSize(data.lastOk?.sizeBytes ?? null)}
                icon={HardDrive}
                hint={data.localDir}
              />
              <StatCard
                label={tr("Extra backup folders")}
                value={data.settings.extraDirs.length}
                hint={tr(`Daily at ${hourLabel(data.settings.scheduleHour)} · kept ${data.settings.keepDays} days`)}
              />
            </div>

            <BackupSettingsCard initial={data.settings} />

            <SectionCard title={tr("Backup history")} contentClassName="p-0">
              <DataTable
                data={data.runs}
                columns={columns}
                getRowId={(r) => r.id}
                pageSize={20}
                emptyTitle={tr("No backups recorded yet")}
                emptyDescription={tr("Click “Back up now” above to create your first backup.")}
              />
            </SectionCard>
          </div>
        )}
      </Loaded>
    </>
  );
}

function BackupSettingsCard({ initial }: { initial: BackupSettings }) {
  const [extraDirs, setExtraDirs] = useState<string[]>(initial.extraDirs);
  const [newDir, setNewDir] = useState("");
  const [scheduleHour, setScheduleHour] = useState(String(initial.scheduleHour));
  const [keepDays, setKeepDays] = useState(String(initial.keepDays));
  const [busy, setBusy] = useState(false);

  const addDir = () => {
    const clean = newDir.trim();
    if (!clean) return;
    if (!extraDirs.includes(clean)) setExtraDirs([...extraDirs, clean]);
    setNewDir("");
  };

  const save = async () => {
    setBusy(true);
    try {
      await api("/backups/settings", {
        method: "PATCH",
        body: { extraDirs, scheduleHour: Number(scheduleHour), keepDays: Number(keepDays) },
      });
      refreshAll();
      toast.success(tr("Backup settings saved"));
    } catch (e) {
      toast.error(tr("Settings not saved"), { description: tr(errorMessage(e)) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard
      title={tr("Schedule & extra backup folders")}
      description={tr("Point an extra folder at a plugged-in USB drive (e.g. /Volumes/SHOP_USB/IBMS) or your Google Drive desktop sync folder so backups are automatically copied off this PC.")}
    >
      <div className="grid gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={tr("Daily automatic backup time")} htmlFor="bkp-hour">
            <Select value={scheduleHour} onValueChange={setScheduleHour}>
              <SelectTrigger id="bkp-hour"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Array.from({ length: 24 }, (_, h) => (
                  <SelectItem key={h} value={String(h)}>{hourLabel(h)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label={tr("Keep local backups (days)")} htmlFor="bkp-days" hint={tr("Older automatic dumps are cleaned up automatically (7–365 days).")}>
            <Input id="bkp-days" type="number" min={7} max={365} value={keepDays} onChange={(e) => setKeepDays(e.target.value)} />
          </Field>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{tr("Extra copy folders (USB / Google Drive)")}</label>
          {extraDirs.length === 0 ? (
            <InfoNote>{tr("No extra folder configured yet. Backups are saved only on this computer until you add a USB or Google Drive folder.")}</InfoNote>
          ) : (
            <ul className="space-y-1.5">
              {extraDirs.map((dir) => (
                <li key={dir} className="flex items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-xs">
                  <span className="truncate font-mono">{dir}</span>
                  <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" onClick={() => setExtraDirs(extraDirs.filter((d) => d !== dir))}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={newDir}
              onChange={(e) => setNewDir(e.target.value)}
              placeholder="/Volumes/USB_BACKUP/IBMS"
              className="font-mono text-xs"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addDir();
                }
              }}
            />
            <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={addDir} disabled={!newDir.trim() || extraDirs.length >= 5}>
              <FolderPlus className="size-4" /> {tr("Add folder")}
            </Button>
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
            {tr(busy ? "Saving…" : "Save settings")}
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
