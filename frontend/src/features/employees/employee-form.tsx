"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Field } from "@/components/shared/form-field";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { CNIC_PATTERN, PHONE_PATTERN } from "@/lib/domain/parties";
import type { Employee } from "@/types/domain";
import { tr } from "@/lib/i18n";

export const DEPARTMENT_LABELS: Record<Employee["department"], string> = {
  MANAGEMENT: "Management",
  SALES: "Sales counter",
  ACCOUNTS: "Accounts",
  INVENTORY: "Store / inventory",
  MACHINES: "Press machines",
  GENERAL: "General staff",
};
const DEPARTMENTS = Object.keys(DEPARTMENT_LABELS) as Employee["department"][];

const schema = z
  .object({
    name: z.string().trim().min(2, "Enter the full name").max(80),
    designation: z.string().trim().min(2, "Enter the job title").max(60),
    department: z.enum(DEPARTMENTS as [Employee["department"], ...Employee["department"][]]),
    phone: z.string().trim().regex(PHONE_PATTERN, "Enter a valid number, e.g. 0300-1234567"),
    cnic: z.string().trim().refine((v) => v === "" || CNIC_PATTERN.test(v), "CNIC must be 13 digits (12345-1234567-1)"),
    joinDate: z.string().min(1, "Choose the joining date").refine((d) => d <= DEMO_TODAY, "Joining date can't be in the future"),
    monthlySalary: z.number().min(0, "Cannot be negative").max(5_000_000),
    status: z.enum(["ACTIVE", "ON_LEAVE", "LEFT"]),
    hasLogin: z.boolean(),
    username: z.string().trim(),
    roleId: z.string(),
  })
  .refine((v) => !v.hasLogin || /^[a-z][a-z0-9._]{2,23}$/.test(v.username), { path: ["username"], message: "3–24 lowercase letters, digits, dot or underscore; starts with a letter" })
  .refine((v) => !v.hasLogin || v.roleId !== "", { path: ["roleId"], message: "Choose a role" });

type FormValues = z.infer<typeof schema>;

function EmployeeForm({ employee }: { employee?: Employee }) {
  const router = useRouter();
  const { state, actions } = useData();
  const isEdit = !!employee;
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      name: employee?.name ?? "",
      designation: employee?.designation ?? "",
      department: employee?.department ?? "SALES",
      phone: employee?.phone ?? "",
      cnic: employee?.cnic ?? "",
      joinDate: employee?.joinDate ?? DEMO_TODAY,
      monthlySalary: employee?.monthlySalary ?? 0,
      status: employee?.status ?? "ACTIVE",
      hasLogin: !!employee?.userAccount,
      username: employee?.userAccount?.username ?? "",
      roleId: employee?.userAccount?.roleId ?? "",
    },
  });
  const { register, control, handleSubmit, watch, setError, formState } = form;
  const errors = formState.errors;
  const hasLogin = watch("hasLogin");
  const roleId = watch("roleId");
  const ownerRole = state.roles.find((r) => r.code === "OWNER");
  const isOwner = employee?.userAccount?.roleId === ownerRole?.id;

  const onSubmit = handleSubmit((v) => {
    const taken = state.employees.find((e) => e.id !== employee?.id && e.userAccount?.username === v.username);
    if (v.hasLogin && taken) {
      setError("username", { message: `Already used by ${taken.name}` });
      return;
    }
    const data: Omit<Employee, "id" | "code"> = {
      name: v.name.trim(),
      designation: v.designation.trim(),
      department: v.department,
      phone: v.phone.trim(),
      cnic: v.cnic.trim(),
      joinDate: v.joinDate,
      monthlySalary: v.monthlySalary,
      status: v.status,
      userAccount: v.hasLogin ? { username: v.username, roleId: v.roleId, lastLogin: employee?.userAccount?.lastLogin ?? null, twoFactor: employee?.userAccount?.twoFactor ?? false } : null,
    };
    if (isEdit && employee) {
      actions.updateEmployee(employee.id, data);
      toast.success(tr("Employee updated (demo)"), { description: tr("Saved in this browser session only.") });
      router.push(`/employees/${employee.id}`);
    } else {
      const id = actions.addEmployee(data);
      toast.success(tr("Employee added (demo)"), { description: tr("Saved in this browser session only. No login invitation was sent.") });
      router.push(`/employees/${id}`);
    }
  });

  return (
    <>
      <PageHeader
        title={tr(isEdit ? `Edit ${employee.name}` : "Add Employee")}
        breadcrumbs={[{ label: "Employees", href: "/employees" }, ...(isEdit ? [{ label: employee.name, href: `/employees/${employee.id}` }, { label: "Edit" }] : [{ label: "Add" }])]}
      />
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <SectionCard title={tr("Personal & job details")}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={tr("Full name")} htmlFor="emp-name" required error={errors.name?.message}><Input id="emp-name" {...register("name")} /></Field>
              <Field label={tr("Designation")} htmlFor="emp-desig" required error={errors.designation?.message}><Input id="emp-desig" placeholder={tr("e.g. Salesman")} {...register("designation")} /></Field>
              <Field label={tr("Department")} htmlFor="emp-dept">
                <Controller control={control} name="department" render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="emp-dept" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>{DEPARTMENTS.map((d) => <SelectItem key={d} value={d}>{tr(DEPARTMENT_LABELS[d])}</SelectItem>)}</SelectContent>
                  </Select>
                )} />
              </Field>
              <Field label={tr("Mobile")} htmlFor="emp-phone" required error={errors.phone?.message}><Input id="emp-phone" inputMode="tel" placeholder="0300-1234567" {...register("phone")} /></Field>
              <Field label={tr("CNIC")} htmlFor="emp-cnic" error={errors.cnic?.message} hint={tr("Optional. Shown masked on the profile.")}><Input id="emp-cnic" placeholder="12345-1234567-1" {...register("cnic")} /></Field>
              <Field label={tr("Joining date")} htmlFor="emp-join" error={errors.joinDate?.message}><Input id="emp-join" type="date" max={DEMO_TODAY} {...register("joinDate")} /></Field>
              <Field label={tr("Monthly salary (Rs)")} htmlFor="emp-salary" error={errors.monthlySalary?.message} hint={tr("Payroll is not part of this phase; salaries are paid through Expenses.")}>
                <Controller control={control} name="monthlySalary" render={({ field }) => <NumberInput id="emp-salary" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} />} />
              </Field>
              <Field label={tr("Status")} htmlFor="emp-status">
                <Controller control={control} name="status" render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} disabled={isOwner}>
                    <SelectTrigger id="emp-status" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ACTIVE">{tr("Active")}</SelectItem>
                      <SelectItem value="ON_LEAVE">{tr("On leave")}</SelectItem>
                      <SelectItem value="LEFT">{tr("Left the business")}</SelectItem>
                    </SelectContent>
                  </Select>
                )} />
              </Field>
            </div>
          </SectionCard>
        </div>
        <div className="space-y-4">
          <SectionCard title={tr("System login")}>
            <div className="space-y-3">
              <Controller control={control} name="hasLogin" render={({ field }) => (
                <label className="flex items-center gap-2 text-sm"><Switch checked={field.value} onCheckedChange={field.onChange} disabled={isOwner} /> {tr("Can sign in to the system")}</label>
              )} />
              {hasLogin && (
                <>
                  <Field label={tr("Username")} htmlFor="emp-user" required error={errors.username?.message}><Input id="emp-user" autoComplete="off" {...register("username")} /></Field>
                  <Field label={tr("Role")} htmlFor="emp-role" required error={errors.roleId?.message} hint={tr(state.roles.find((r) => r.id === roleId)?.description)}>
                    <Controller control={control} name="roleId" render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange} disabled={isOwner}>
                        <SelectTrigger id="emp-role" className="w-full"><SelectValue placeholder={tr("Choose role")} /></SelectTrigger>
                        <SelectContent>{state.roles.filter((r) => r.code !== "OWNER" || isOwner).map((r) => <SelectItem key={r.id} value={r.id}>{tr(r.name)}</SelectItem>)}</SelectContent>
                      </Select>
                    )} />
                  </Field>
                  <InfoNote>{tr("No password is set here. With the backend, the employee receives a one-time invite to set their own password.")}</InfoNote>
                </>
              )}
              {isOwner && <InfoNote tone="warning">{tr("The Owner account's role and login can't be changed here.")}</InfoNote>}
            </div>
          </SectionCard>
          <div className="flex flex-col gap-2">
            <Button type="submit" disabled={formState.isSubmitting}>{tr(isEdit ? "Save changes (demo)" : "Add employee (demo)")}</Button>
            <Button type="button" variant="outline" asChild><Link href={isEdit ? `/employees/${employee.id}` : "/employees"}>{tr("Cancel")}</Link></Button>
          </div>
        </div>
      </form>
    </>
  );
}

export function NewEmployeeView() {
  return <EmployeeForm />;
}

export function EditEmployeeView({ id }: { id: string }) {
  const { derived } = useData();
  const employee = derived.employeeById.get(id);
  if (!employee) return <RecordNotFound entity={tr("Employee")} backHref="/employees" backLabel="Back to employees" />;
  return <EmployeeForm key={employee.id} employee={employee} />;
}
