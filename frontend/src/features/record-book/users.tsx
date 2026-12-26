"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, KeyRound, Pencil, Plus, Shield, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { api, errorMessage } from "@/lib/api/client";
import { useUser } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import type { AuditEntry, PermissionInfo, RoleCode, RoleInfo, UserAccount } from "@/lib/api/types";
import { Loaded } from "./common";
import { tr } from "@/lib/i18n";

const ROLE_LABELS: Record<RoleCode, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  ACCOUNTANT: "Accountant",
  SALES: "Counter / salesman",
};

const ROLE_DESCRIPTIONS: Record<RoleCode, string> = {
  OWNER: "Full access, including cancelling bills, reversing payments and managing all logins.",
  ADMIN: "Day-to-day management, editing bills, adding counter/accountant logins and backups.",
  ACCOUNTANT: "Customers, bills, payments, cash book, reports and activity log.",
  SALES: "Counter billing and recording payments. Financial totals and settings stay hidden.",
};

function formatDateTime(iso: string | null): string {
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

/* ------------------------------------------------------------------ Users & Roles */

export function UsersView() {
  const me = useUser();
  const isOwner = me.roles.includes("OWNER");
  const state = useApi<{ users: UserAccount[] }>("/users");
  const rolesState = useApi<{ roles: RoleInfo[]; permissions: PermissionInfo[] }>("/users/roles");

  const columns: Column<UserAccount>[] = [
    {
      id: "name",
      header: "Person",
      cell: (u) => (
        <div>
          <div className="font-medium">
            {tr(u.fullName)}
            {u.id === me.id && <Badge variant="outline" className="ms-2 text-[11px]">{tr("You")}</Badge>}
          </div>
          <div className="text-xs text-muted-foreground">{u.username}</div>
        </div>
      ),
      sortValue: (u) => u.fullName,
    },
    {
      id: "role",
      header: "Role",
      cell: (u) => (u.role ? <Badge variant="secondary">{tr(ROLE_LABELS[u.role])}</Badge> : <span className="text-xs text-muted-foreground">—</span>),
      sortValue: (u) => u.role ?? "",
    },
    {
      id: "status",
      header: "Status",
      cell: (u) => <StatusBadge tone={u.isActive ? "success" : "neutral"} label={tr(u.isActive ? "Active" : "Switched off")} />,
      sortValue: (u) => (u.isActive ? 1 : 0),
    },
    {
      id: "lastLogin",
      header: "Last sign-in",
      cell: (u) => <span className="num text-xs text-muted-foreground">{tr(formatDateTime(u.lastLoginAt))}</span>,
      sortValue: (u) => u.lastLoginAt ?? "",
      hideBelow: "md",
    },
    {
      id: "sessions",
      header: "Signed in",
      cell: (u) => <span className="num text-xs text-muted-foreground">{u.activeSessions > 0 ? `${u.activeSessions} ${tr(u.activeSessions === 1 ? "device" : "devices")}` : "—"}</span>,
      align: "right",
      hideBelow: "lg",
    },
    {
      id: "actions",
      header: "",
      align: "right",
      cell: (u) => {
        const locked = !isOwner && (u.role === "OWNER" || u.role === "ADMIN");
        if (locked) return <span className="text-xs text-muted-foreground">{tr("Owner only")}</span>;
        return (
          <div className="flex items-center justify-end gap-1">
            <EditUserDialog user={u} isOwner={isOwner} isSelf={u.id === me.id} />
            <ResetPasswordDialog user={u} />
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title={tr("Staff Logins")}
        description={tr("Add logins for counter staff, accountants or administrators. Logins are never deleted so the activity log always shows who did what.")}
        actions={<AddUserDialog isOwner={isOwner} />}
      />
      <Loaded state={state}>
        {({ users }) => {
          const active = users.filter((u) => u.isActive).length;
          const signedIn = users.reduce((s, u) => s + u.activeSessions, 0);
          return (
            <Tabs defaultValue="logins">
              <TabsList>
                <TabsTrigger value="logins">{tr("Logins")} ({users.length})</TabsTrigger>
                <TabsTrigger value="roles">{tr("What each role can do")}</TabsTrigger>
              </TabsList>
              <TabsContent value="logins" className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <StatCard label={tr("Active logins")} value={active} icon={UserCheck} hint={tr(`${users.length} total`)} />
                  <StatCard label={tr("Switched off")} value={users.length - active} icon={UserX} hint={tr("Kept for history")} />
                  <StatCard label={tr("Active sessions")} value={signedIn} icon={ShieldCheck} hint={tr("Signed in right now")} />
                </div>
                <DataTable
                  data={users}
                  columns={columns}
                  getRowId={(u) => u.id}
                  searchPlaceholder={tr("Search name or username…")}
                  searchText={(u) => `${u.fullName} ${u.username} ${u.role ?? ""}`}
                  emptyTitle={tr("No logins found")}
                />
              </TabsContent>
              <TabsContent value="roles" className="mt-4">
                <Loaded state={rolesState}>
                  {({ roles, permissions }) => (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {roles.map((r) => (
                          <SectionCard key={r.code} title={tr(ROLE_LABELS[r.code] ?? r.name)} description={tr(ROLE_DESCRIPTIONS[r.code] ?? "")}>
                            <div className="text-xs text-muted-foreground">{r.permissions.length} {tr("permissions")}</div>
                          </SectionCard>
                        ))}
                      </div>
                      <SectionCard title={tr("Permission breakdown")} contentClassName="p-0">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>{tr("Action")}</TableHead>
                              {roles.map((r) => (
                                <TableHead key={r.code} className="text-center">{tr(ROLE_LABELS[r.code] ?? r.name)}</TableHead>
                              ))}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {permissions.map((p) => (
                              <TableRow key={p.code}>
                                <TableCell>
                                  <div className="text-sm">{tr(p.description)}</div>
                                  <div className="font-mono text-[11px] text-muted-foreground">{p.code}</div>
                                </TableCell>
                                {roles.map((r) => (
                                  <TableCell key={r.code} className="text-center">
                                    {r.permissions.includes(p.code) ? <Check className="mx-auto size-4 text-success" /> : <span className="text-muted-foreground/40">—</span>}
                                  </TableCell>
                                ))}
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </SectionCard>
                    </div>
                  )}
                </Loaded>
              </TabsContent>
            </Tabs>
          );
        }}
      </Loaded>
    </>
  );
}

function AddUserDialog({ isOwner }: { isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<RoleCode>("SALES");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allowedRoles: RoleCode[] = isOwner ? ["SALES", "ACCOUNTANT", "ADMIN", "OWNER"] : ["SALES", "ACCOUNTANT"];

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/users", { method: "POST", body: { fullName: fullName.trim(), username: username.trim(), role, password } });
      refreshAll();
      toast.success(tr(`Login "${username.trim()}" created`));
      setOpen(false);
      setFullName("");
      setUsername("");
      setRole("SALES");
      setPassword("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8"><Plus /> {tr("Add login")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Add a staff login")}</DialogTitle>
          <DialogDescription>{tr("Give each person their own login so the activity log shows who entered each bill or payment.")}</DialogDescription>
        </DialogHeader>
        <form
          id="add-user-form"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label={tr("Full name")} htmlFor="u-name" required>
            <Input id="u-name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={tr("e.g. Bilal Ahmed")} />
          </Field>
          <Field label={tr("Username")} htmlFor="u-username" required hint={tr("Letters, numbers, dot, dash or underscore. No spaces.")}>
            <Input id="u-username" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="bilal" />
          </Field>
          <Field label={tr("Role")} htmlFor="u-role" required>
            <Select value={role} onValueChange={(v) => setRole(v as RoleCode)}>
              <SelectTrigger id="u-role"><SelectValue /></SelectTrigger>
              <SelectContent>
                {allowedRoles.map((r) => (
                  <SelectItem key={r} value={r}>{tr(ROLE_LABELS[r])}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">{tr(ROLE_DESCRIPTIONS[role])}</p>
          </Field>
          <Field label={tr("Password")} htmlFor="u-pass" required hint={tr("At least 10 characters.")}>
            <Input id="u-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        <DialogFooter>
          <Button type="submit" form="add-user-form" disabled={busy || !fullName.trim() || !username.trim() || password.length < 10}>
            {tr("Create login")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditUserDialog({ user, isOwner, isSelf }: { user: UserAccount; isOwner: boolean; isSelf: boolean }) {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(user.fullName);
  const [role, setRole] = useState<RoleCode>(user.role ?? "SALES");
  const [isActive, setIsActive] = useState(user.isActive);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowedRoles: RoleCode[] = isOwner ? ["SALES", "ACCOUNTANT", "ADMIN", "OWNER"] : ["SALES", "ACCOUNTANT"];

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { fullName: fullName.trim() };
      if (!isSelf) {
        body.role = role;
        body.isActive = isActive;
      }
      await api(`/users/${user.id}`, { method: "PATCH", body });
      refreshAll();
      toast.success(tr(`${fullName.trim()} updated`));
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setFullName(user.fullName); setRole(user.role ?? "SALES"); setIsActive(user.isActive); setError(null); } }}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 px-2 sm:px-2.5" title={tr("Edit")}><Pencil className="size-3.5" /> <span className="hidden sm:inline">{tr("Edit")}</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr(`Edit ${user.fullName}`)}</DialogTitle>
          <DialogDescription>{tr("Username")}: {user.username}</DialogDescription>
        </DialogHeader>
        <form
          id={`edit-user-${user.id}`}
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label={tr("Full name")} htmlFor={`eu-name-${user.id}`} required>
            <Input id={`eu-name-${user.id}`} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          {!isSelf && (
            <>
              <Field label={tr("Role")} htmlFor={`eu-role-${user.id}`}>
                <Select value={role} onValueChange={(v) => setRole(v as RoleCode)}>
                  <SelectTrigger id={`eu-role-${user.id}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {allowedRoles.map((r) => (
                      <SelectItem key={r} value={r}>{tr(ROLE_LABELS[r])}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <label className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm">
                <div>
                  <div className="font-medium">{tr("Login active")}</div>
                  <div className="text-xs text-muted-foreground">{tr("Switching off signs this person out immediately.")}</div>
                </div>
                <Switch checked={isActive} onCheckedChange={setIsActive} />
              </label>
            </>
          )}
          {isSelf && <InfoNote>{tr("To avoid locking yourself out, you can't change your own role or switch off your own login.")}</InfoNote>}
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        <DialogFooter>
          <Button type="submit" form={`edit-user-${user.id}`} disabled={busy || !fullName.trim()}>{tr("Save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ user }: { user: UserAccount }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/users/${user.id}/password`, { method: "POST", body: { password } });
      refreshAll();
      toast.success(tr(`Password reset for ${user.fullName}`), { description: tr("They have been signed out on all devices.") });
      setOpen(false);
      setPassword("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setPassword(""); setError(null); } }}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 px-2 sm:px-2.5" title={tr("Reset password")}><KeyRound className="size-3.5" /> <span className="hidden sm:inline">{tr("Reset password")}</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr(`Reset password for ${user.fullName}`)}</DialogTitle>
          <DialogDescription>{tr("This signs them out everywhere and sets a new password.")}</DialogDescription>
        </DialogHeader>
        <form
          id={`reset-pw-${user.id}`}
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label={tr("New password")} htmlFor={`rp-${user.id}`} required hint={tr("At least 10 characters.")}>
            <Input id={`rp-${user.id}`} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        <DialogFooter>
          <Button type="submit" form={`reset-pw-${user.id}`} disabled={busy || password.length < 10}>{tr("Set new password")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Dialog for any signed-in user to change their own password from the header user menu. */
export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (newPassword !== confirm) {
      setError("New passwords do not match");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("/auth/password", { method: "POST", body: { currentPassword, newPassword } });
      toast.success(tr("Password changed"), { description: tr("Other devices have been signed out.") });
      onOpenChange(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (o) { setCurrentPassword(""); setNewPassword(""); setConfirm(""); setError(null); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Change your password")}</DialogTitle>
          <DialogDescription>{tr("You stay signed in on this browser; any other devices are signed out.")}</DialogDescription>
        </DialogHeader>
        <form
          id="change-own-pw"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label={tr("Current password")} htmlFor="cp-old" required>
            <Input id="cp-old" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </Field>
          <Field label={tr("New password")} htmlFor="cp-new" required hint={tr("At least 10 characters.")}>
            <Input id="cp-new" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
          <Field label={tr("Repeat new password")} htmlFor="cp-confirm" required>
            <Input id="cp-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        <DialogFooter>
          <Button type="submit" form="change-own-pw" disabled={busy || !currentPassword || newPassword.length < 10 || !confirm}>
            {tr("Update password")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ Activity Log */

const ACTION_LABELS: Record<string, string> = {
  BILL_RECORDED: "Bill recorded",
  BILL_EDITED: "Bill edited",
  BILL_CANCELLED: "Bill cancelled",
  PAYMENT_RECEIVED: "Payment received",
  PAYMENT_ALLOCATED: "Advance applied to bill",
  PAYMENT_REVERSED: "Payment reversed",
  CUSTOMER_CREATED: "Customer added",
  CUSTOMER_UPDATED: "Customer edited",
  CUSTOMER_OPENING_BALANCE: "Opening balance set",
  ITEM_ADDED: "Item added",
  ITEM_UPDATED: "Item updated",
  ITEM_RATE_CHANGED: "Item rate changed",
  CASH_OUT_RECORDED: "Cash out recorded",
  CASH_OUT_CANCELLED: "Cash out cancelled",
  CASH_COUNTED: "Daily cash counted",
  MONEY_ACCOUNT_CREATED: "Account added",
  EMPLOYEE_CREATED: "Staff member added",
  EMPLOYEE_TX_RECORDED: "Staff advance / Eidi recorded",
  EMPLOYEE_TX_REVERSED: "Staff transaction reversed",
  EMPLOYEE_SIGNATURE_ADDED: "Staff signature saved",
  EMPLOYEE_SIGNATURE_REPLACED: "Staff signature replaced",
  OWNER_CREATED: "Owner login created",
  USER_CREATED: "Login created",
  USER_UPDATED: "Login updated",
  USER_DEACTIVATED: "Login switched off",
  USER_REACTIVATED: "Login switched on",
  USER_PASSWORD_RESET: "Password reset",
  PASSWORD_CHANGED: "Own password changed",
  ATTACHMENT_UPLOADED: "Photo attached",
  ATTACHMENT_REMOVED: "Photo hidden",
  BACKUP_RUN: "Backup completed",
  BACKUP_FAILED: "Backup failed",
  BACKUP_SETTINGS_UPDATED: "Backup folders updated",
};

function entityLink(type: string, id: string | null): string | null {
  if (!id) return null;
  if (type === "sales_invoice") return `/bills/${id}`;
  if (type === "payment") return `/sales/payments/${id}`;
  if (type === "party") return `/customers/${id}`;
  if (type === "employee") return `/staff/${id}`;
  return null;
}

function summarizeDetails(after: unknown): string {
  if (!after || typeof after !== "object") return "—";
  const obj = after as Record<string, unknown>;
  const picks = ["number", "username", "fullName", "name", "fileName", "amount", "total", "role", "reason", "status", "error"];
  const parts: string[] = [];
  for (const k of picks) {
    const v = obj[k];
    if (v !== undefined && v !== null && v !== "") parts.push(`${k}: ${String(v)}`);
  }
  return parts.length ? parts.join(" · ") : JSON.stringify(obj).slice(0, 120);
}

export function ActivityLogView() {
  const [action, setAction] = useState("ALL");
  const [entityType, setEntityType] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [limit, setLimit] = useState(100);

  const params = new URLSearchParams();
  params.set("limit", String(limit));
  if (action !== "ALL") params.set("action", action);
  if (entityType !== "ALL") params.set("entityType", entityType);
  if (from) params.set("from", from);
  if (to) params.set("to", to);

  const state = useApi<{ entries: AuditEntry[]; more: boolean; actions: string[] }>(`/audit?${params.toString()}`);

  const columns: Column<AuditEntry>[] = [
    {
      id: "at",
      header: "When",
      cell: (e) => <span className="num whitespace-nowrap text-xs">{tr(formatDateTime(e.at))}</span>,
    },
    {
      id: "who",
      header: "Who",
      cell: (e) => (
        <div>
          <div className="text-sm font-medium">{tr(e.userName ?? "System")}</div>
          {e.username && <div className="text-xs text-muted-foreground">{e.username}</div>}
        </div>
      ),
    },
    {
      id: "action",
      header: "Action",
      cell: (e) => {
        const tone = e.action.includes("CANCEL") || e.action.includes("REVERSE") || e.action.includes("DEACTIVAT") || e.action.includes("FAIL")
          ? "danger"
          : e.action.includes("EDIT") || e.action.includes("RESET") || e.action.includes("REMOVED")
            ? "warning"
            : "neutral";
        return <StatusBadge tone={tone} label={tr(ACTION_LABELS[e.action] ?? e.action)} />;
      },
    },
    {
      id: "details",
      header: "Details",
      cell: (e) => {
        const href = entityLink(e.entityType, e.entityId);
        const summary = summarizeDetails(e.after);
        return (
          <div className="max-w-md text-xs text-muted-foreground">
            <span className="text-foreground">{summary}</span>
            {href && (
              <Link href={href} className="ms-2 font-medium text-primary hover:underline">
                {tr("Open")} →
              </Link>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title={tr("Activity Log")}
        description={tr("Every bill, payment, edit, reversal, login change, attachment and backup recorded in order. Entries can never be edited or deleted.")}
      />
      <Loaded state={state}>
        {({ entries, more, actions }) => (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2.5 rounded-xl border bg-card p-3 sm:flex sm:flex-wrap sm:items-end sm:gap-3">
              <div className="sm:min-w-[190px]">
                <label className="mb-1 block text-xs text-muted-foreground">{tr("Action")}</label>
                <Select value={action} onValueChange={setAction}>
                  <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">{tr("All actions")}</SelectItem>
                    {actions.map((a) => (
                      <SelectItem key={a} value={a}>{tr(ACTION_LABELS[a] ?? a)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:min-w-[160px]">
                <label className="mb-1 block text-xs text-muted-foreground">{tr("Record type")}</label>
                <Select value={entityType} onValueChange={setEntityType}>
                  <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">{tr("All records")}</SelectItem>
                    <SelectItem value="sales_invoice">{tr("Bills")}</SelectItem>
                    <SelectItem value="payment">{tr("Payments")}</SelectItem>
                    <SelectItem value="party">{tr("Customers")}</SelectItem>
                    <SelectItem value="user">{tr("Logins")}</SelectItem>
                    <SelectItem value="attachment">{tr("Photos")}</SelectItem>
                    <SelectItem value="backup">{tr("Backups")}</SelectItem>
                    <SelectItem value="employee_transaction">{tr("Staff advances")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:contents">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">{tr("From")}</label>
                  <Input type="date" className="h-9 w-full sm:w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">{tr("To")}</label>
                  <Input type="date" className="h-9 w-full sm:w-36" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
              </div>
              {(action !== "ALL" || entityType !== "ALL" || from || to) && (
                <Button variant="ghost" size="sm" className="h-9 justify-self-start" onClick={() => { setAction("ALL"); setEntityType("ALL"); setFrom(""); setTo(""); }}>
                  {tr("Clear")}
                </Button>
              )}
            </div>
            <DataTable
              data={entries}
              columns={columns}
              getRowId={(e) => String(e.id)}
              pageSize={50}
              searchPlaceholder={tr("Search user, action or details…")}
              searchText={(e) => `${e.userName ?? ""} ${e.username ?? ""} ${ACTION_LABELS[e.action] ?? e.action} ${summarizeDetails(e.after)}`}
              emptyTitle={tr("No activity matches these filters")}
            />
            {more && (
              <div className="flex justify-center">
                <Button variant="outline" size="sm" onClick={() => setLimit((l) => Math.min(500, l + 100))}>
                  <Shield className="size-3.5" /> {tr("Load more entries")}
                </Button>
              </div>
            )}
          </div>
        )}
      </Loaded>
    </>
  );
}
