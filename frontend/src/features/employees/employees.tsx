"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BadgeCheck, CircleAlert, Gift, HandCoins, Pencil, PenLine, Plus, Power, UserPlus, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { ConfirmationDialog, DetailList, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { api, errorMessage } from "@/lib/api/client";
import { rs, toAmount } from "@/lib/api/money";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import { METHOD_ACCOUNT_KINDS, METHOD_LABELS, PAYMENT_METHODS, type MoneyAccount, type PaymentMethod } from "@/lib/api/types";
import { formatDate } from "@/lib/domain/format";
import { Loaded, todayPK, useIdempotencyKey } from "@/features/record-book/common";
import { SignaturePad } from "./signature-pad";
import {
  CATEGORY_OF,
  CATEGORY_TONE,
  TX_LABELS,
  TX_TYPES_BY_CATEGORY,
  type Employee,
  type EmployeeListItem,
  type EmployeeTx,
  type EmployeeTxCategory,
  type EmployeeTxType,
} from "./shared";
import { tr } from "@/lib/i18n";

export function CategoryBadge({ type }: { type: EmployeeTxType }) {
  return (
    <Badge variant="outline" className={`whitespace-nowrap ${CATEGORY_TONE[CATEGORY_OF[type]]}`}>
      {tr(TX_LABELS[type])}
    </Badge>
  );
}

export function SignedMark({ signed }: { signed: boolean }) {
  return signed ? (
    <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400"><BadgeCheck className="size-3.5" /> {tr("Signed")}</span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400"><CircleAlert className="size-3.5" /> {tr("Not signed")}</span>
  );
}

// ── Overview: dashboard + employee list ──

interface Summary {
  totals: { advances: string; repayments: string; outstanding: string; eidi: string; bonus: string; other: string };
  counts: { active: number; inactive: number; unsigned: number };
  owing: EmployeeListItem[];
  recent: EmployeeTx[];
}

export function EmployeesView() {
  const summary = useApi<Summary>("/employees/summary");
  const list = useApi<{ employees: EmployeeListItem[] }>("/employees");
  const canManage = useCan("employees.manage");
  const canPay = useCan("employees.pay");

  const columns: Column<EmployeeListItem>[] = [
    {
      id: "name",
      header: "Employee",
      cell: (e) => (
        <div className="min-w-0">
          <div className="font-medium">{tr(e.fullName)}</div>
          <div className="text-xs text-muted-foreground"><span className="num">{tr(e.code)}</span>{tr(e.designation ? ` · ${e.designation}` : "")}</div>
        </div>
      ),
      sortValue: (e) => e.fullName,
    },
    { id: "status", header: "Status", cell: (e) => (e.status === "ACTIVE" ? <Badge variant="outline">{tr("Active")}</Badge> : <Badge variant="secondary">{tr("Inactive")}</Badge>), sortValue: (e) => e.status, hideBelow: "md" },
    { id: "owes", header: "Owes (advance)", cell: (e) => <Money value={rs(e.outstanding)} className={rs(e.outstanding) > 0 ? "font-semibold text-amber-700 dark:text-amber-400" : "text-muted-foreground"} />, sortValue: (e) => rs(e.outstanding), align: "right" },
    { id: "eidi", header: "Eidi", cell: (e) => <Money value={rs(e.eidi)} hideZero />, sortValue: (e) => rs(e.eidi), align: "right" },
    { id: "bonus", header: "Bonus", cell: (e) => <Money value={rs(e.bonus)} hideZero />, sortValue: (e) => rs(e.bonus), align: "right" },
    { id: "unsigned", header: "Signatures", cell: (e) => (e.unsigned > 0 ? <span className="text-xs font-medium text-amber-700">{e.unsigned} {tr("not signed")}</span> : <span className="text-xs text-muted-foreground">{tr("All signed")}</span>), sortValue: (e) => e.unsigned, hideBelow: "md" },
  ];
  const filters: FilterDef<EmployeeListItem>[] = [
    { id: "status", label: "Status", options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }], predicate: (e, v) => e.status === v },
    { id: "owing", label: "Balance", options: [{ value: "owes", label: "Owes money" }], predicate: (e) => rs(e.outstanding) > 0 },
  ];

  return (
    <>
      <PageHeader
        title={tr("Staff Advances & Eidi")}
        description={tr("Advances, repayments, Eidi and bonuses for shop staff, each signed by the employee.")}
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm" className="h-8"><Link href="/staff/transactions">{tr("All transactions")}</Link></Button>
            {canManage && <EmployeeDialog />}
          </div>
        }
      />
      <Loaded state={summary}>
        {(s) => (
          <>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard featured label={tr("Staff owe the shop")} icon={Wallet} value={<Money value={rs(s.totals.outstanding)} decimals={0} />} hint={tr(`${s.owing.length} ${s.owing.length === 1 ? "employee" : "employees"} with an advance`)} />
              <StatCard label={tr("Advances given")} icon={HandCoins} value={<Money value={rs(s.totals.advances)} decimals={0} />} hint={tr(`Repaid: Rs ${rs(s.totals.repayments).toLocaleString("en-US")}`)} />
              <StatCard label={tr("Eidi given")} icon={Gift} value={<Money value={rs(s.totals.eidi)} decimals={0} />} hint={tr("Not returned; a shop expense")} />
              <StatCard label={tr("Bonuses & gifts")} icon={Gift} value={<Money value={rs(s.totals.bonus) + rs(s.totals.other)} decimals={0} />} hint={tr(`Bonus Rs ${rs(s.totals.bonus).toLocaleString("en-US")} · other Rs ${rs(s.totals.other).toLocaleString("en-US")}`)} />
            </div>
            {s.counts.unsigned > 0 && (
              <InfoNote className="mb-4">
                {s.counts.unsigned} {tr(s.counts.unsigned === 1 ? "transaction has" : "transactions have")} {tr("no employee signature yet. Open it from the employee's page and tap")} <strong>{tr("Take signature")}</strong>.
              </InfoNote>
            )}
          </>
        )}
      </Loaded>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <SectionCard title={tr("Staff")}>
          <Loaded state={list}>
            {({ employees }) => (
              <DataTable
                data={employees}
                columns={columns}
                getRowId={(e) => e.id}
                searchText={(e) => `${e.fullName} ${e.code} ${e.phone ?? ""} ${e.designation ?? ""}`}
                searchPlaceholder={tr("Find an employee…")}
                filters={filters}
                defaultSort={{ id: "name" }}
                rowHref={(e) => `/staff/${e.id}`}
                exportFileName="employees"
                emptyTitle={tr("No employees yet")}
                emptyDescription={tr(canManage ? "Add each staff member once; then record their advances and Eidi from their page." : undefined)}
                dense
              />
            )}
          </Loaded>
        </SectionCard>
        <div className="space-y-4">
          <Loaded state={summary}>
            {(s) => (
              <>
                <SectionCard title={tr("Who owes the shop")}>
                  {s.owing.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{tr("No employee has an advance outstanding.")}</p>
                  ) : (
                    <div className="divide-y">
                      {s.owing.map((e) => (
                        <Link key={e.id} href={`/staff/${e.id}`} className="flex items-center justify-between gap-2 py-2 text-sm hover:text-primary">
                          <span className="truncate">{tr(e.fullName)}</span>
                          <Money value={rs(e.outstanding)} className="font-semibold" />
                        </Link>
                      ))}
                    </div>
                  )}
                </SectionCard>
                <SectionCard title={tr("Recent")} action={<Link href="/staff/transactions" className="text-xs text-primary hover:underline">{tr("See all")}</Link>}>
                  {s.recent.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{tr("Nothing recorded yet.")}{tr(canPay ? " Open an employee to give an advance or Eidi." : "")}</p>
                  ) : (
                    <div className="divide-y">
                      {s.recent.map((t) => (
                        <Link key={t.id} href={`/staff/transactions/${t.id}`} className={`flex items-center gap-2 py-2 text-sm hover:bg-muted/40 ${t.status === "REVERSED" ? "opacity-60" : ""}`}>
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">{tr(t.employeeName)}</div>
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><CategoryBadge type={t.type} /> {tr(formatDate(t.date))}</div>
                          </div>
                          <Money value={rs(t.amount)} className={t.status === "REVERSED" ? "line-through" : "font-semibold"} />
                        </Link>
                      ))}
                    </div>
                  )}
                </SectionCard>
              </>
            )}
          </Loaded>
        </div>
      </div>
    </>
  );
}

// ── Add / edit employee ──

export function EmployeeDialog({ employee, trigger }: { employee?: Employee; trigger?: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => ({
    fullName: employee?.fullName ?? "",
    phone: employee?.phone ?? "",
    designation: employee?.designation ?? "",
    joiningDate: employee?.joiningDate ?? "",
    notes: employee?.notes ?? "",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = { fullName: form.fullName.trim(), phone: form.phone.trim(), designation: form.designation.trim(), joiningDate: form.joiningDate || undefined, notes: form.notes.trim() };
    try {
      if (employee) {
        await api(`/employees/${employee.id}`, { method: "PATCH", body: { ...body, version: employee.version } });
        toast.success(tr("Employee updated"));
      } else {
        const r = await api<{ employee: Employee }>("/employees", { method: "POST", body });
        toast.success(tr(`${r.employee.fullName} added`), { description: tr(r.employee.code) });
        router.push(`/staff/${r.employee.id}`);
      }
      refreshAll();
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger ?? <Button size="sm" className="h-8"><UserPlus /> {tr("Add employee")}</Button>}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr(employee ? `Edit ${employee.fullName}` : "Add an employee")}</DialogTitle>
          <DialogDescription>{tr("Only the name is required.")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={tr("Full name")} htmlFor="emp-name" required className="sm:col-span-2"><Input id="emp-name" value={form.fullName} onChange={set("fullName")} autoFocus /></Field>
          <Field label={tr("Job / designation")} htmlFor="emp-role"><Input id="emp-role" value={form.designation} onChange={set("designation")} placeholder={tr("e.g. Cutter, Helper, Driver")} /></Field>
          <Field label={tr("Phone")} htmlFor="emp-phone" hint={tr("Optional")}><Input id="emp-phone" inputMode="tel" value={form.phone} onChange={set("phone")} placeholder={tr("03xx-xxxxxxx")} /></Field>
          <Field label={tr("Joining date")} htmlFor="emp-join" hint={tr("Optional")}><Input id="emp-join" type="date" max={todayPK()} value={form.joiningDate} onChange={set("joiningDate")} /></Field>
          <Field label={tr("Notes")} htmlFor="emp-notes" hint={tr("Optional")} className="sm:col-span-2"><Textarea id="emp-notes" rows={2} value={form.notes} onChange={set("notes")} /></Field>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{tr("Cancel")}</Button>
          <Button onClick={() => void save()} disabled={busy || form.fullName.trim().length < 2}>{tr(employee ? "Save" : "Add employee")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Employee profile ──

export function EmployeeProfileView({ id }: { id: string }) {
  const state = useApi<{ employee: Employee; transactions: EmployeeTx[] }>(`/employees/${id}`);
  return (
    <Loaded state={state} entity={tr("Employee")} backHref="/staff">
      {({ employee, transactions }) => <EmployeeProfile employee={employee} transactions={transactions} />}
    </Loaded>
  );
}

function EmployeeProfile({ employee: e, transactions }: { employee: Employee; transactions: EmployeeTx[] }) {
  const canManage = useCan("employees.manage");
  const canPay = useCan("employees.pay");
  const t = e.totals;
  const unsigned = transactions.filter((x) => x.status === "POSTED" && !x.signed).length;

  const toggle = async () => {
    try {
      await api(`/employees/${e.id}`, { method: "PATCH", body: { version: e.version, status: e.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" } });
      refreshAll();
      toast.success(tr(e.status === "ACTIVE" ? `${e.fullName} deactivated` : `${e.fullName} is active again`));
    } catch (err) {
      toast.error(tr(errorMessage(err)));
    }
  };

  const columns: Column<EmployeeTx>[] = [
    { id: "date", header: "Date", cell: (x) => <div><div>{tr(formatDate(x.date))}</div><div className="num text-xs text-muted-foreground">{tr(x.number)}</div></div>, sortValue: (x) => `${x.date} ${x.createdAt}` },
    { id: "type", header: "Type", cell: (x) => <CategoryBadge type={x.type} />, sortValue: (x) => x.type, exportValue: (x) => TX_LABELS[x.type] },
    { id: "desc", header: "Description", cell: (x) => <div className="max-w-[260px]"><div className="truncate" dir="auto">{tr(x.description)}</div>{x.status === "REVERSED" && <div className="text-xs text-destructive">{tr("Reversed:")} {tr(x.reverseReason)}</div>}</div>, sortValue: (x) => x.description, hideBelow: "md" },
    { id: "method", header: "Paid by", cell: (x) => <span className="text-xs">{tr(METHOD_LABELS[x.method])} · {tr(x.accountName)}</span>, sortValue: (x) => x.method, hideBelow: "lg" },
    { id: "sign", header: "Signature", cell: (x) => (x.status === "REVERSED" ? <span className="text-xs text-muted-foreground">—</span> : <SignedMark signed={x.signed} />), sortValue: (x) => (x.signed ? 1 : 0), exportValue: (x) => (x.signed ? "Signed" : "Not signed"), hideBelow: "sm" },
    { id: "amount", header: "Amount", cell: (x) => <Money value={rs(x.amount)} className={x.status === "REVERSED" ? "text-muted-foreground line-through" : x.category === "REPAYMENT" ? "text-sky-700" : "font-semibold"} />, sortValue: (x) => rs(x.amount), align: "right" },
  ];

  return (
    <>
      <PageHeader
        title={tr(e.fullName)}
        breadcrumbs={[{ label: "Staff", href: "/staff" }, { label: e.fullName }]}
        description={tr([e.code, e.designation, e.phone, e.joiningDate ? `joined ${formatDate(e.joiningDate)}` : null].filter(Boolean).join(" · "))}
        actions={
          <div className="flex flex-wrap gap-2">
            {canPay && <EmployeeTxDialog employee={e} />}
            {canManage && <EmployeeDialog employee={e} trigger={<Button variant="outline" size="sm" className="h-8"><Pencil /> {tr("Edit")}</Button>} />}
            {canManage && (
              <ConfirmationDialog
                trigger={<Button variant="outline" size="sm" className="h-8"><Power /> {tr(e.status === "ACTIVE" ? "Deactivate" : "Activate")}</Button>}
                title={tr(e.status === "ACTIVE" ? `Deactivate ${e.fullName}?` : `Activate ${e.fullName}?`)}
                description={tr(e.status === "ACTIVE" ? "Their record and history stay. While inactive, only repayments can be recorded for them." : "They can receive advances and Eidi again.")}
                confirmLabel={tr(e.status === "ACTIVE" ? "Deactivate" : "Activate")}
                onConfirm={() => void toggle()}
              />
            )}
          </div>
        }
      />
      {e.status === "INACTIVE" && <InfoNote className="mb-4">{tr("This employee is inactive. Their history is kept; only repayments can be recorded.")}</InfoNote>}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard featured label={tr("Owes the shop")} icon={Wallet} value={<Money value={rs(t.outstanding)} decimals={0} />} hint={tr(`Advances Rs ${rs(t.advances).toLocaleString("en-US")} − repaid Rs ${rs(t.repayments).toLocaleString("en-US")}`)} />
        <StatCard label={tr("Eidi received")} icon={Gift} value={<Money value={rs(t.eidi)} decimals={0} />} hint={tr("Gift from the shop, not owed")} />
        <StatCard label={tr("Bonuses")} icon={Gift} value={<Money value={rs(t.bonus)} decimals={0} />} hint={tr("Not owed")} />
        <StatCard label={tr("Other help & gifts")} icon={HandCoins} value={<Money value={rs(t.other)} decimals={0} />} hint={tr("Not owed")} />
      </div>
      {unsigned > 0 && <InfoNote className="mb-4">{unsigned} {tr(unsigned === 1 ? "entry is" : "entries are")} {tr("not signed yet. Open the entry and take the signature.")}</InfoNote>}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <SectionCard title={tr("All transactions")} description={tr("Newest first. Click one for its receipt and signature.")}>
          <DataTable
            data={transactions}
            columns={columns}
            getRowId={(x) => x.id}
            searchText={(x) => `${x.number} ${x.description} ${TX_LABELS[x.type]}`}
            defaultSort={{ id: "date", desc: true }}
            rowHref={(x) => `/staff/transactions/${x.id}`}
            rowClassName={(x) => (x.status === "REVERSED" ? "opacity-60" : undefined)}
            exportFileName={`employee-${e.code}`}
            emptyTitle={tr("Nothing recorded yet")}
            emptyDescription={tr(canPay ? "Use “Give money / take repayment” above." : undefined)}
            dense
          />
        </SectionCard>
        <SectionCard title={tr("Details")}>
          <DetailList
            columns={1}
            items={[
              { label: "Employee no.", value: e.code },
              { label: "Job", value: e.designation ?? "—" },
              { label: "Phone", value: e.phone ?? "—" },
              { label: "Joined", value: e.joiningDate ? formatDate(e.joiningDate) : "—" },
              { label: "Status", value: e.status === "ACTIVE" ? "Active" : "Inactive" },
              { label: "Notes", value: e.notes ?? "—" },
            ]}
          />
        </SectionCard>
      </div>
    </>
  );
}

// ── Give money / take repayment ──

export function EmployeeTxDialog({ employee }: { employee: Employee }) {
  const router = useRouter();
  const inactive = employee.status !== "ACTIVE";
  const owed = rs(employee.totals.outstanding);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<EmployeeTxCategory>(inactive ? "REPAYMENT" : "RECOVERABLE");
  const [type, setType] = useState<EmployeeTxType>(inactive ? "REPAYMENT" : "SALARY_ADVANCE");
  const [date, setDate] = useState(todayPK());
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [accountId, setAccountId] = useState("");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [padKey, setPadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, renewKey] = useIdempotencyKey();
  const accounts = useApi<{ accounts: MoneyAccount[] }>(open ? "/accounts/money" : null);
  const options = (accounts.data?.accounts ?? []).filter((a) => a.isActive && METHOD_ACCOUNT_KINDS[method].includes(a.kind));
  const account = options.some((a) => a.id === accountId) ? accountId : (options[0]?.id ?? "");

  const pickCategory = (c: EmployeeTxCategory) => {
    setCategory(c);
    setType(TX_TYPES_BY_CATEGORY[c][0]!);
  };

  const problem =
    amount <= 0 ? "Enter the amount" : description.trim().length < 2 ? "Write what it is for" : !account ? `No account set up for ${METHOD_LABELS[method]}` : category === "REPAYMENT" && amount > owed ? `${employee.fullName} owes only Rs ${owed.toLocaleString("en-US")}` : null;

  const reset = () => {
    setCategory(inactive ? "REPAYMENT" : "RECOVERABLE");
    setType(inactive ? "REPAYMENT" : "SALARY_ADVANCE");
    setDate(todayPK());
    setAmount(0);
    setDescription("");
    setNotes("");
    setSignature(null);
    setPadKey((k) => k + 1);
    setError(null);
    renewKey();
  };

  const save = async () => {
    if (problem) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ transaction: { id: string; number: string; signed: boolean } }>("/employee-transactions", {
        method: "POST",
        idempotencyKey: key,
        body: { employeeId: employee.id, date, type, amount: toAmount(amount), method, accountId: account, description: description.trim(), notes: notes.trim() || undefined, signature: signature ?? undefined },
      });
      refreshAll();
      toast.success(tr(`${TX_LABELS[type]} ${r.transaction.number} saved`), { description: tr(r.transaction.signed ? "Signed by the employee." : "Not signed yet: take the signature from the receipt page.") });
      reset();
      setOpen(false);
      router.push(`/staff/transactions/${r.transaction.id}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const verb = category === "REPAYMENT" ? "returned" : "received";
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8"><Plus /> {tr("Give money / take repayment")}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>{tr(employee.fullName)}</DialogTitle>
          <DialogDescription>{tr("Owes the shop now:")} <strong>{tr("Rs")} {tr(owed.toLocaleString("en-US"))}</strong></DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3" role="radiogroup" aria-label={tr("Kind")}>
            {(["RECOVERABLE", "NON_RECOVERABLE", "REPAYMENT"] as EmployeeTxCategory[]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                disabled={inactive && c !== "REPAYMENT"}
                onClick={() => pickCategory(c)}
                className={`rounded-lg border px-3 py-2 text-start text-xs transition disabled:opacity-40 ${category === c ? `${CATEGORY_TONE[c]} ring-2 ring-primary/40` : "hover:bg-muted"}`}
              >
                <div className="text-sm font-semibold">{tr(c === "RECOVERABLE" ? "Advance" : c === "NON_RECOVERABLE" ? "Eidi / bonus / gift" : "Repayment")}</div>
                <div className="text-muted-foreground">{tr(c === "RECOVERABLE" ? "Employee will return it" : c === "NON_RECOVERABLE" ? "Not returned" : "Employee gives money back")}</div>
              </button>
            ))}
          </div>
          {category !== "REPAYMENT" && (
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={tr("Type")}>
              {TX_TYPES_BY_CATEGORY[category].map((t) => (
                <Button key={t} type="button" role="radio" aria-checked={type === t} size="sm" variant={type === t ? "default" : "outline"} className="h-8" onClick={() => setType(t)}>
                  {tr(TX_LABELS[t])}
                </Button>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {category === "RECOVERABLE" && "This adds to what the employee owes the shop."}
            {category === "NON_RECOVERABLE" && "Recorded as a shop expense. It does not add to what the employee owes."}
            {category === "REPAYMENT" && (owed > 0 ? `Up to Rs ${owed.toLocaleString("en-US")} can be repaid.` : "This employee owes nothing, so there is nothing to repay.")}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={tr("Amount (Rs)")} htmlFor="etx-amount" required><NumberInput id="etx-amount" value={amount} onValueChange={setAmount} autoFocus /></Field>
            <Field label={tr("Date")} htmlFor="etx-date" required><Input id="etx-date" type="date" max={todayPK()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label={tr(category === "REPAYMENT" ? "Received by" : "Paid by")} htmlFor="etx-method">
              <Select value={method} onValueChange={(m) => { setMethod(m as PaymentMethod); setAccountId(""); }}>
                <SelectTrigger id="etx-method" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{tr(METHOD_LABELS[m])}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label={tr(category === "REPAYMENT" ? "Into" : "From")} htmlFor="etx-account">
              <Select value={account} onValueChange={setAccountId} disabled={options.length === 0}>
                <SelectTrigger id="etx-account" className="w-full"><SelectValue placeholder={tr("None set up")} /></SelectTrigger>
                <SelectContent>{options.map((a) => <SelectItem key={a.id} value={a.id}>{tr(a.name)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label={tr("Description / reason")} htmlFor="etx-desc" required className="sm:col-span-2">
              <Input id="etx-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={tr(category === "RECOVERABLE" ? "e.g. Advance against December salary" : category === "NON_RECOVERABLE" ? "e.g. Eid ul Fitr 2026" : "e.g. Cut from December salary")} />
            </Field>
            <Field label={tr("Notes")} htmlFor="etx-notes" hint={tr("Optional")} className="sm:col-span-2"><Textarea id="etx-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
          <div>
            <div className="mb-1.5 flex items-center gap-1.5 text-sm font-medium"><PenLine className="size-4" /> {tr(employee.fullName)} {tr("signs that they")} {tr(verb)} {tr("Rs")} {tr(amount ? amount.toLocaleString("en-US") : "…")}</div>
            <SignaturePad key={padKey} onChange={setSignature} />
            {!signature && <p className="mt-1 text-xs text-amber-700">{tr("You can save without a signature; the entry is then marked “Not signed” until the employee signs.")}</p>}
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{tr("Cancel")}</Button>
          <Button onClick={() => void save()} disabled={busy || !!problem} title={tr(problem ?? undefined)}>{tr(signature ? "Save signed entry" : "Save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

