"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { PAYMENT_METHOD_LABELS, formatDate } from "@/lib/domain/format";
import { balanceOf } from "@/lib/domain/journal";
import type { PaymentMethod } from "@/types/domain";

const METHODS = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[];
export const MAINTENANCE_CATEGORY = "exc-maintenance";

const schema = z
  .object({
    date: z.string().min(1, "Choose a date").refine((d) => d <= DEMO_TODAY, "Date can't be in the future"),
    categoryId: z.string().min(1, "Choose a category"),
    amount: z.number({ error: "Enter an amount" }).positive("Amount must be greater than zero").max(50_000_000, "Amount looks too large — check the figure"),
    method: z.enum(METHODS as [PaymentMethod, ...PaymentMethod[]]),
    accountId: z.string().min(1, "Choose the account it was paid from"),
    description: z.string().trim().min(3, "Describe what was paid for").max(160),
    machineId: z.string(),
    recordedBy: z.string().min(1, "Choose who is recording this"),
    hasReceipt: z.boolean(),
  })
  .refine((v) => v.categoryId !== MAINTENANCE_CATEGORY || v.machineId !== "", { path: ["machineId"], message: "Choose the machine this maintenance was for" });

type FormValues = z.infer<typeof schema>;

export function NewExpenseView() {
  const router = useRouter();
  const { state, derived, actions } = useData();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: { date: DEMO_TODAY, categoryId: "", amount: 0, method: "CASH", accountId: "acc-cash", description: "", machineId: "", recordedBy: "emp-1", hasReceipt: false },
  });
  const { register, control, handleSubmit, watch, setValue, setError, formState } = form;
  const errors = formState.errors;
  const method = watch("method");
  const accountId = watch("accountId");
  const amount = watch("amount");
  const date = watch("date");
  const categoryId = watch("categoryId");
  const account = derived.accountById.get(accountId);
  const available = account ? balanceOf(derived.journal, account.code, { to: date || DEMO_TODAY }) : 0;
  const accounts = state.moneyAccounts.filter((a) => (method === "CASH" ? a.kind === "CASH" : a.kind === "BANK"));
  const category = derived.expenseCategoryById.get(categoryId);
  const staff = state.employees.filter((e) => e.status !== "LEFT");

  const onSubmit = handleSubmit((v) => {
    if (v.amount > available) {
      setError("amount", { message: `${account?.name ?? "The account"} only had Rs ${available.toLocaleString("en-US")} on ${formatDate(v.date)}` });
      return;
    }
    const id = actions.addExpense({
      date: v.date,
      categoryId: v.categoryId,
      amount: v.amount,
      method: v.method,
      accountId: v.accountId,
      description: v.description.trim(),
      machineId: v.machineId || null,
      recordedBy: v.recordedBy,
      hasReceipt: v.hasReceipt,
      createdInSession: true,
    });
    toast.success("Expense recorded (demo)", { description: "Saved in this browser session only. The account balance and profit & loss have been recalculated." });
    router.push(`/expenses/all/${id}`);
  });

  return (
    <>
      <PageHeader title="Add Expense" breadcrumbs={[{ label: "Expenses", href: "/expenses" }, { label: "Add Expense" }]} description="Record money paid out for running the business. Payments to suppliers for goods go through Purchases instead." />
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <SectionCard title="Expense">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Category" htmlFor="exp-cat" required error={errors.categoryId?.message} hint={category ? `${category.description} · posts to GL ${category.accountCode}` : undefined}>
                <Controller
                  control={control}
                  name="categoryId"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={(v) => field.onChange(v)}>
                      <SelectTrigger id="exp-cat" className="w-full" aria-invalid={!!errors.categoryId}>
                        <SelectValue placeholder="Choose category" />
                      </SelectTrigger>
                      <SelectContent>
                        {state.expenseCategories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field label="Date" htmlFor="exp-date" required error={errors.date?.message}>
                <Input id="exp-date" type="date" max={DEMO_TODAY} {...register("date")} />
              </Field>
              <Field label="Amount (Rs)" htmlFor="exp-amount" required error={errors.amount?.message}>
                <Controller control={control} name="amount" render={({ field }) => <NumberInput id="exp-amount" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} aria-invalid={!!errors.amount} />} />
              </Field>
              <Field label="Machine" htmlFor="exp-machine" required={categoryId === MAINTENANCE_CATEGORY} error={errors.machineId?.message} hint="Link maintenance, electricity or repairs to a press to see its true cost.">
                <Controller
                  control={control}
                  name="machineId"
                  render={({ field }) => (
                    <Select value={field.value || "none"} onValueChange={(v) => field.onChange(v === "none" ? "" : v)}>
                      <SelectTrigger id="exp-machine" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not machine-related</SelectItem>
                        {state.machines.map((m) => (
                          <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field label="Description" htmlFor="exp-desc" required error={errors.description?.message} className="sm:col-span-2">
                <Textarea id="exp-desc" rows={2} placeholder="e.g. LESCO bill for November — shop meter" {...register("description")} />
              </Field>
            </div>
          </SectionCard>
          <SectionCard title="Payment">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Paid by" htmlFor="exp-method">
                <Select
                  value={method}
                  onValueChange={(v) => {
                    setValue("method", v as PaymentMethod);
                    setValue("accountId", v === "CASH" ? "acc-cash" : "acc-bank-1");
                  }}
                >
                  <SelectTrigger id="exp-method" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {METHODS.map((m) => (
                      <SelectItem key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Paid from" htmlFor="exp-account" error={errors.accountId?.message} hint={account ? <>Balance on {formatDate(date || DEMO_TODAY)}: <Money value={available} decimals={0} /></> : undefined}>
                <Select value={accountId} onValueChange={(v) => setValue("accountId", v)}>
                  <SelectTrigger id="exp-account" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Recorded by" htmlFor="exp-by" error={errors.recordedBy?.message}>
                <Controller
                  control={control}
                  name="recordedBy"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="exp-by" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {staff.map((e) => (
                          <SelectItem key={e.id} value={e.id}>{e.name} — {e.designation}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <div className="flex items-end">
                <Controller
                  control={control}
                  name="hasReceipt"
                  render={({ field }) => (
                    <label htmlFor="exp-receipt" className="flex h-9 cursor-pointer items-center gap-2 text-sm">
                      <Checkbox id="exp-receipt" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
                      Paper receipt / bill kept on file
                    </label>
                  )}
                />
              </div>
            </div>
          </SectionCard>
        </div>
        <div className="space-y-4">
          <SectionCard title="Summary">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Category</dt><dd className="font-medium">{category?.name ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">From</dt><dd className="font-medium">{account?.name ?? "—"}</dd></div>
              <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>Amount</dt><dd><Money value={Number.isFinite(amount) ? amount : 0} /></dd></div>
              {Number.isFinite(amount) && amount > 0 && (
                <div className="flex justify-between text-xs"><dt className="text-muted-foreground">Balance after</dt><dd><Money value={available - amount} colorize /></dd></div>
              )}
            </dl>
            {Number.isFinite(amount) && amount > available && <InfoNote tone="warning" className="mt-3">This is more than the account held on that date. Accounts cannot go below zero; choose another account or transfer money first.</InfoNote>}
            <div className="mt-4 flex flex-col gap-2">
              <Button type="submit" disabled={formState.isSubmitting}>Save expense (demo)</Button>
              <Button type="button" variant="outline" asChild>
                <Link href="/expenses/all">Cancel</Link>
              </Button>
            </div>
          </SectionCard>
          <InfoNote>Posting debits the category&apos;s expense account and credits the cash/bank account. Saved expenses can&apos;t be edited; a correction will be a reversal (backend feature).</InfoNote>
        </div>
      </form>
    </>
  );
}
