"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { KeyRound, Pencil, Plus, RotateCcw, Save, ShieldAlert, ShieldCheck, UserPlus, Users } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { DetailList, FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader, type Crumb } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { isWithin, resolvePreset } from "@/lib/domain/dates";
import { formatDate, initials } from "@/lib/domain/format";
import { invoiceTotals } from "@/lib/domain/invoice";
import { jobCharge } from "@/lib/domain/machines";
import { sum } from "@/lib/domain/money";
import { PERMISSION_GROUPS } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import type { Employee, Role } from "@/types/domain";
import { DEPARTMENT_LABELS } from "./employee-form";
import { tr } from "@/lib/i18n";

function maskCnic(cnic: string): string {
  const d = cnic.replace(/-/g, "");
  return d.length === 13 ? `${d.slice(0, 5)}-•••••••-${d.slice(12)}` : "—";
}

/* ------------------------------------------------------------------ */
/* List                                                               */
/* ------------------------------------------------------------------ */

export function EmployeesListView() {
  const { state, derived } = useData();
  const active = state.employees.filter((e) => e.status !== "LEFT");
  const columns: Column<Employee>[] = [
    {
      id: "name",
      header: "Employee",
      cell: (e) => (
        <div className="flex items-center gap-2.5">
          <Avatar className="size-8"><AvatarFallback className="text-xs">{tr(initials(e.name))}</AvatarFallback></Avatar>
          <div className="min-w-0"><div className="font-medium">{tr(e.name)}{e.createdInSession && <DemoBadge className="ms-2" />}</div><div className="num text-xs text-muted-foreground">{tr(e.code)}</div></div>
        </div>
      ),
      sortValue: (e) => e.name,
      exportValue: (e) => `${e.code} ${e.name}`,
    },
    { id: "designation", header: "Designation", cell: (e) => e.designation, sortValue: (e) => e.designation },
    { id: "department", header: "Department", cell: (e) => DEPARTMENT_LABELS[e.department], sortValue: (e) => e.department, hideBelow: "md" },
    { id: "phone", header: "Phone", cell: (e) => <span className="num text-xs">{tr(e.phone)}</span>, exportValue: (e) => e.phone, hideBelow: "lg" },
    { id: "login", header: "System login", cell: (e) => (e.userAccount ? <span className="text-xs"><span className="font-medium">{tr(e.userAccount.username)}</span> · {tr(derived.roleById.get(e.userAccount.roleId)?.name)}</span> : <span className="text-xs text-muted-foreground">{tr("No login")}</span>), exportValue: (e) => (e.userAccount ? `${e.userAccount.username} (${derived.roleById.get(e.userAccount.roleId)?.name})` : ""), hideBelow: "sm" },
    { id: "salary", header: "Salary", cell: (e) => <Money value={e.monthlySalary} decimals={0} hideZero />, sortValue: (e) => e.monthlySalary, align: "right", hideBelow: "lg" },
    { id: "status", header: "Status", cell: (e) => <StatusBadge status={e.status} />, sortValue: (e) => e.status },
  ];
  const filters: FilterDef<Employee>[] = [
    { id: "dept", label: "Department", options: Object.entries(DEPARTMENT_LABELS).map(([value, label]) => ({ value, label })), predicate: (e, v) => e.department === v },
    { id: "status", label: "Status", options: [{ value: "ACTIVE", label: "Active" }, { value: "ON_LEAVE", label: "On leave" }, { value: "LEFT", label: "Left" }], predicate: (e, v) => e.status === v },
    { id: "login", label: "Login", options: [{ value: "yes", label: "Has login" }, { value: "no", label: "No login" }], predicate: (e, v) => !!e.userAccount === (v === "yes") },
  ];
  return (
    <>
      <PageHeader title={tr("Employees")} description={tr("Staff records and who can sign in to the system.")} actions={<Button asChild><Link href="/employees/new"><UserPlus /> {tr("Add employee")}</Link></Button>} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={tr("Active staff")} icon={Users} value={state.employees.filter((e) => e.status === "ACTIVE").length} hint={tr(`${state.employees.filter((e) => e.status === "ON_LEAVE").length} on leave`)} />
        <StatCard label={tr("System users")} icon={KeyRound} value={state.employees.filter((e) => e.userAccount && e.status !== "LEFT").length} href="/settings/users" />
        <StatCard label={tr("Monthly salaries")} value={<Money value={sum(active, (e) => e.monthlySalary)} decimals={0} />} hint={tr("Active + on leave")} />
        <StatCard label={tr("Without 2-step login")} emphasis="warning" value={state.employees.filter((e) => e.userAccount && !e.userAccount.twoFactor).length} hint={tr("Users to enrol (backend feature)")} />
      </div>
      <DataTable data={state.employees} columns={columns} getRowId={(e) => e.id} rowHref={(e) => `/employees/${e.id}`} searchText={(e) => `${e.code} ${e.name} ${e.designation} ${e.phone} ${e.userAccount?.username ?? ""}`} searchPlaceholder={tr("Search name, code, phone or username…")} filters={filters} defaultSort={{ id: "name" }} exportFileName="employees" />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Profile                                                            */
/* ------------------------------------------------------------------ */

export function EmployeeDetailView({ id }: { id: string }) {
  const { state, derived } = useData();
  const e = derived.employeeById.get(id);
  const month = resolvePreset("this_month");
  const activity = useMemo(() => {
    if (!e) return null;
    const invoices = state.salesInvoices.filter((i) => i.status === "POSTED" && i.salespersonId === e.id && isWithin(i.date, month));
    const jobs = state.machineJobs.filter((j) => j.operatorId === e.id && isWithin(j.startDate, month) && j.status !== "CANCELLED");
    const expenses = state.expenses.filter((x) => x.recordedBy === e.id && isWithin(x.date, month));
    return { invoices, sales: sum(invoices, (i) => invoiceTotals(i).grandTotal), jobs, jobValue: sum(jobs, jobCharge), hours: sum(jobs, (j) => j.hours), expenses };
  }, [e, state, month]);
  if (!e || !activity) return <RecordNotFound entity={tr("Employee")} backHref="/employees" backLabel="Back to employees" />;
  const role = e.userAccount ? derived.roleById.get(e.userAccount.roleId) : undefined;

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <Avatar className="size-10"><AvatarFallback>{tr(initials(e.name))}</AvatarFallback></Avatar>
            {tr(e.name)}
          </span>
        }
        breadcrumbs={[{ label: "Employees", href: "/employees" }, { label: e.name }]}
        meta={<><StatusBadge status={e.status} />{e.createdInSession ? <DemoBadge /> : <StatusBadge tone="neutral" label={tr("Sample data")} />}</>}
        actions={<Button asChild><Link href={`/employees/${e.id}/edit`}><Pencil /> {tr("Edit")}</Link></Button>}
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={tr("Sales this month")} value={<Money value={activity.sales} decimals={0} />} hint={tr(`${activity.invoices.length} invoices as salesperson`)} />
        <StatCard label={tr("Machine jobs this month")} value={activity.jobs.length} hint={<>{activity.hours} {tr("machine hours ·")} <Money value={activity.jobValue} decimals={0} /></>} />
        <StatCard label={tr("Expenses recorded")} value={activity.expenses.length} hint={<Money value={sum(activity.expenses, (x) => x.amount)} decimals={0} />} />
        <StatCard label={tr("With the business since")} value={formatDate(e.joinDate)} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title={tr("Details")} className="lg:col-span-2">
          <DetailList
            items={[
              { label: "Employee code", value: e.code },
              { label: "Designation", value: e.designation },
              { label: "Department", value: DEPARTMENT_LABELS[e.department] },
              { label: "Mobile", value: e.phone },
              { label: "CNIC", value: e.cnic ? maskCnic(e.cnic) : "Not recorded" },
              { label: "Joining date", value: formatDate(e.joinDate) },
              { label: "Monthly salary", value: e.monthlySalary ? <Money value={e.monthlySalary} decimals={0} /> : "—" },
            ]}
          />
        </SectionCard>
        <SectionCard title={tr("System login")}>
          {e.userAccount ? (
            <div className="space-y-3">
              <DetailList
                columns={1}
                items={[
                  { label: "Username", value: e.userAccount.username },
                  { label: "Role", value: role ? <Link href="/employees/permissions" className="text-primary hover:underline">{tr(role.name)}</Link> : "—" },
                  { label: "Last sign-in", value: e.userAccount.lastLogin ? formatDate(e.userAccount.lastLogin) : "Never" },
                  { label: "2-step verification", value: e.userAccount.twoFactor ? <span className="inline-flex items-center gap-1 text-success"><ShieldCheck className="size-3.5" /> {tr("On")}</span> : <span className="inline-flex items-center gap-1 text-[oklch(0.5_0.12_60)]"><ShieldAlert className="size-3.5" /> {tr("Off")}</span> },
                ]}
              />
              {role && <p className="text-xs text-muted-foreground">{tr(role.description)} ({role.permissions.length} {tr("permissions)")}</p>}
              <div className="flex flex-wrap gap-2">
                <FutureFeatureButton feature="Sending a password reset link"><RotateCcw /> {tr("Reset password")}</FutureFeatureButton>
                <FutureFeatureButton feature="Signing a user out of all devices">{tr("Sign out everywhere")}</FutureFeatureButton>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{tr("This employee cannot sign in.")} <Link href={`/employees/${e.id}/edit`} className="text-primary hover:underline">{tr("Give access")}</Link></p>
          )}
        </SectionCard>
      </div>
      <InfoNote className="mt-4">{tr("Attendance, advances and payroll are not part of this phase. Salaries are recorded as expenses under Salaries & Wages.")}</InfoNote>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Roles                                                              */
/* ------------------------------------------------------------------ */

function AddRoleDialog() {
  const { state, actions } = useData();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [copyFrom, setCopyFrom] = useState("none");
  const [attempted, setAttempted] = useState(false);
  const trimmed = name.trim();
  const error = trimmed.length < 3 ? "Enter a role name" : state.roles.some((r) => r.name.toLowerCase() === trimmed.toLowerCase()) ? "A role with this name exists" : undefined;
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setName(""); setDescription(""); setCopyFrom("none"); setAttempted(false); } }}>
      <DialogTrigger asChild><Button><Plus /> {tr("Add role")}</Button></DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{tr("New role")}</DialogTitle>
          <DialogDescription>{tr("Start empty or copy the permissions of an existing role, then adjust them in the permission matrix.")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field label={tr("Role name")} htmlFor="role-name" required error={attempted ? error : undefined}><Input id="role-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("e.g. Godown Supervisor")} maxLength={40} /></Field>
          <Field label={tr("Description")} htmlFor="role-desc"><Textarea id="role-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={160} /></Field>
          <Field label={tr("Copy permissions from")} htmlFor="role-copy">
            <Select value={copyFrom} onValueChange={setCopyFrom}>
              <SelectTrigger id="role-copy" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{tr("Start with no permissions")}</SelectItem>
                {state.roles.filter((r) => r.code !== "OWNER").map((r) => <SelectItem key={r.id} value={r.id}>{tr(r.name)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{tr("Cancel")}</Button>
          <Button
            onClick={() => {
              setAttempted(true);
              if (error) return;
              const perms = state.roles.find((r) => r.id === copyFrom)?.permissions ?? [];
              actions.addRole({ code: trimmed.toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 20), name: trimmed, description: description.trim(), permissions: [...perms], isSystem: false });
              toast.success(tr("Role added (demo)"), { description: tr("Saved in this browser session only.") });
              setOpen(false);
            }}
          >
            {tr("Add role")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RolesView({ crumbs = [{ label: "Employees", href: "/employees" }, { label: "Roles" }] }: { crumbs?: Crumb[] }) {
  const { state } = useData();
  const sensitive = new Set(PERMISSION_GROUPS.flatMap((g) => g.permissions.filter((p) => p.sensitive).map((p) => p.code)));
  const total = PERMISSION_GROUPS.reduce((n, g) => n + g.permissions.length, 0);
  const permissionsHref = crumbs[0]?.href === "/settings" ? "/settings/roles#matrix" : "/employees/permissions";
  return (
    <>
      <PageHeader title={tr("Roles")} breadcrumbs={crumbs} description={tr("A role is a set of permissions. Each user has one role.")} actions={<AddRoleDialog />} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {state.roles.map((r: Role) => {
          const users = state.employees.filter((e) => e.userAccount?.roleId === r.id && e.status !== "LEFT");
          return (
            <SectionCard key={r.id} title={<span className="flex items-center gap-2">{tr(r.name)}{r.isSystem ? <StatusBadge tone="neutral" label={tr("Built-in")} /> : r.createdInSession ? <DemoBadge /> : null}</span>} description={tr(r.description)}>
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div><dt className="text-xs text-muted-foreground">{tr("Users")}</dt><dd className="num font-semibold">{users.length}</dd></div>
                <div><dt className="text-xs text-muted-foreground">{tr("Permissions")}</dt><dd className="num font-semibold">{r.permissions.length}<span className="text-xs font-normal text-muted-foreground">/{total}</span></dd></div>
                <div><dt className="text-xs text-muted-foreground">{tr("Sensitive")}</dt><dd className="num font-semibold">{r.permissions.filter((p) => sensitive.has(p)).length}</dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-1">
                {users.slice(0, 4).map((u) => <Link key={u.id} href={`/employees/${u.id}`} className="rounded bg-muted px-1.5 py-0.5 text-xs hover:bg-muted/70">{tr(u.name)}</Link>)}
                {users.length > 4 && <span className="text-xs text-muted-foreground">+{users.length - 4}</span>}
              </div>
              <Link href={permissionsHref} className="mt-3 inline-block text-xs text-primary hover:underline">{tr("Edit permissions →")}</Link>
            </SectionCard>
          );
        })}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Permission matrix                                                  */
/* ------------------------------------------------------------------ */

export function PermissionMatrix() {
  const { state, actions } = useData();
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const perms = (r: Role) => draft[r.id] ?? r.permissions;
  const dirty = Object.keys(draft).filter((id) => {
    const r = state.roles.find((x) => x.id === id);
    if (!r) return false;
    const a = [...r.permissions].sort().join();
    const b = [...draft[id]].sort().join();
    return a !== b;
  });
  const toggle = (r: Role, code: string, on: boolean) => setDraft((d) => ({ ...d, [r.id]: on ? [...new Set([...perms(r), code])] : perms(r).filter((p) => p !== code) }));
  return (
    <div id="matrix">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground"><ShieldAlert className="me-1 inline size-3.5 text-[oklch(0.5_0.12_60)]" />{tr("Sensitive permissions are marked. The Owner role always has every permission.")}</p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!dirty.length} onClick={() => setDraft({})}><RotateCcw /> {tr("Discard")}</Button>
          <Button
            disabled={!dirty.length}
            onClick={() => {
              for (const id of dirty) actions.updateRole(id, { permissions: draft[id] });
              toast.success(tr(`Permissions updated for ${dirty.length} role${dirty.length > 1 ? "s" : ""} (demo)`), { description: tr("Saved in this browser session only. The backend will enforce permissions on every request.") });
              setDraft({});
            }}
          >
            <Save /> {tr("Save changes")}{tr(dirty.length ? ` (${dirty.length})` : "")}
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full min-w-[880px] text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
              <th className="sticky start-0 z-10 bg-muted/40 px-3 py-2 ps-4 text-start font-medium">{tr("Permission")}</th>
              {state.roles.map((r) => <th key={r.id} className={cn("px-2 py-2 text-center font-medium", dirty.includes(r.id) && "text-primary")}>{tr(r.name)}{dirty.includes(r.id) && " •"}</th>)}
            </tr>
          </thead>
          <tbody>
            {PERMISSION_GROUPS.map((g) => (
              <PermissionGroupRows key={g.module} group={g} roles={state.roles} perms={perms} toggle={toggle} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PermissionGroupRows({ group, roles, perms, toggle }: { group: (typeof PERMISSION_GROUPS)[number]; roles: Role[]; perms: (r: Role) => string[]; toggle: (r: Role, code: string, on: boolean) => void }) {
  return (
    <>
      <tr className="border-b bg-muted/20"><td colSpan={roles.length + 1} className="sticky start-0 px-3 py-1.5 ps-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr(group.module)}</td></tr>
      {group.permissions.map((p) => (
        <tr key={p.code} className="border-b last:border-0 hover:bg-muted/30">
          <td className="sticky start-0 bg-card px-3 py-1.5 ps-4">
            <div className="flex items-center gap-1.5">{tr(p.label)}{p.sensitive && <ShieldAlert className="size-3.5 text-[oklch(0.5_0.12_60)]" aria-label={tr("Sensitive")} />}</div>
            <div className="num text-[11px] text-muted-foreground">{tr(p.code)}</div>
          </td>
          {roles.map((r) => {
            const locked = r.code === "OWNER";
            const checked = perms(r).includes(p.code);
            return (
              <td key={r.id} className="px-2 py-1.5 text-center">
                <Checkbox checked={locked || checked} disabled={locked} onCheckedChange={(c) => toggle(r, p.code, c === true)} aria-label={tr(`${p.label} — ${r.name}`)} />
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

export function PermissionsView() {
  return (
    <>
      <PageHeader title={tr("Permissions")} breadcrumbs={[{ label: "Employees", href: "/employees" }, { label: "Permissions" }]} description={tr("What each role may see and do. In this frontend phase the matrix is for review; enforcement happens on the server once the backend is connected.")} />
      <PermissionMatrix />
    </>
  );
}
