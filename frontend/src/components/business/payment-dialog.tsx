"use client";

import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { Money } from "@/components/shared/money";
import { InfoNote } from "@/components/shared/misc";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { PAYMENT_METHOD_LABELS } from "@/lib/domain/format";
import type { PaymentMethod } from "@/types/domain";
import { tr } from "@/lib/i18n";

const METHODS = Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[];

const schema = z
  .object({
    amount: z.number({ error: "Enter an amount" }).positive("Amount must be greater than zero").max(100_000_000, "Amount looks too large"),
    date: z.string().min(1, "Choose a date").refine((d) => d <= DEMO_TODAY, "Date can't be in the future"),
    method: z.enum(METHODS as [PaymentMethod, ...PaymentMethod[]]),
    accountId: z.string().min(1, "Choose an account"),
    reference: z.string().max(60),
    notes: z.string().max(200),
  })
  .refine((v) => v.method !== "CHEQUE" || v.reference.trim().length > 0, { path: ["reference"], message: "Enter the cheque number" });

type FormValues = z.infer<typeof schema>;

/**
 * PaymentDialog: receive a payment from a customer, or pay a supplier.
 * The new balance is calculated from the ledger, never typed in.
 */
export function PaymentDialog({
  partyType,
  partyId,
  trigger,
  documentId = null,
  defaultAmount,
}: {
  partyType: "CUSTOMER" | "SUPPLIER";
  partyId: string;
  trigger: ReactNode;
  documentId?: string | null;
  defaultAmount?: number;
}) {
  const { state, derived, actions } = useData();
  const [open, setOpen] = useState(false);
  const isCustomer = partyType === "CUSTOMER";
  const party = isCustomer ? derived.customerById.get(partyId) : derived.supplierById.get(partyId);
  const balance = isCustomer ? (derived.receivables.byCustomer.get(partyId)?.balance ?? 0) : (derived.payables.bySupplier.get(partyId)?.balance ?? 0);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { amount: defaultAmount ?? (balance > 0 ? Math.round(balance) : 0), date: DEMO_TODAY, method: "CASH", accountId: "acc-cash", reference: "", notes: "" },
  });
  const amount = form.watch("amount");
  const method = form.watch("method");

  const onSubmit = form.handleSubmit((values) => {
    const id = actions.recordPayment({
      date: values.date,
      direction: isCustomer ? "RECEIPT" : "DISBURSEMENT",
      partyType,
      partyId,
      amount: values.amount,
      method: values.method,
      accountId: values.accountId,
      reference: values.reference.trim(),
      documentId,
      notes: values.notes.trim(),
    });
    toast.success(tr(isCustomer ? "Payment recorded (demo)" : "Supplier payment recorded (demo)"), {
      description: `${id ? "Saved in this browser session only. " : ""}The ledger balance has been recalculated.`,
    });
    setOpen(false);
    form.reset();
  });

  const accounts = state.moneyAccounts.filter((a) => (method === "CASH" ? a.kind === "CASH" : a.kind === "BANK"));

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) form.reset({ amount: defaultAmount ?? (balance > 0 ? Math.round(balance) : 0), date: DEMO_TODAY, method: "CASH", accountId: "acc-cash", reference: "", notes: "" });
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tr(isCustomer ? "Receive payment" : "Pay supplier")}</DialogTitle>
          <DialogDescription>
            {tr(party ? ("businessName" in party ? party.businessName : "") : "")} {tr("— current balance")} <Money value={balance} className="font-medium text-foreground" />
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={tr("Amount (Rs)")} error={form.formState.errors.amount?.message} htmlFor="pay-amount">
              <Input id="pay-amount" type="number" inputMode="decimal" step="0.01" className="num" {...form.register("amount", { valueAsNumber: true })} />
            </Field>
            <Field label={tr("Date")} error={form.formState.errors.date?.message} htmlFor="pay-date">
              <Input id="pay-date" type="date" max={DEMO_TODAY} {...form.register("date")} />
            </Field>
            <Field label={tr("Method")} htmlFor="pay-method">
              <Select
                value={method}
                onValueChange={(v) => {
                  form.setValue("method", v as PaymentMethod);
                  form.setValue("accountId", v === "CASH" ? "acc-cash" : "acc-bank-1");
                }}
              >
                <SelectTrigger id="pay-method" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {tr(PAYMENT_METHOD_LABELS[m])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={tr(isCustomer ? "Deposit to" : "Pay from")} error={form.formState.errors.accountId?.message} htmlFor="pay-account">
              <Select value={form.watch("accountId")} onValueChange={(v) => form.setValue("accountId", v)}>
                <SelectTrigger id="pay-account" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {tr(a.name)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={tr(method === "CHEQUE" ? "Cheque number" : "Reference / transaction ID")} error={form.formState.errors.reference?.message} htmlFor="pay-ref" className="sm:col-span-2">
              <Input id="pay-ref" placeholder={tr(method === "CHEQUE" ? "e.g. 004512" : "Optional")} {...form.register("reference")} />
            </Field>
            <Field label={tr("Notes")} htmlFor="pay-notes" className="sm:col-span-2">
              <Textarea id="pay-notes" rows={2} {...form.register("notes")} />
            </Field>
          </div>
          {Number.isFinite(amount) && amount > 0 && (
            <div className="flex items-center justify-between rounded-md bg-muted/60 px-3 py-2 text-sm">
              <span className="text-muted-foreground">{tr("Balance after this payment")}</span>
              <Money value={balance - amount} className="font-semibold" />
            </div>
          )}
          {Number.isFinite(amount) && amount > balance && balance >= 0 && (
            <InfoNote tone="warning">{tr("The amount is more than the balance. The extra will show as an advance (")}{tr(isCustomer ? "we owe the customer" : "supplier owes us")}).</InfoNote>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tr("Cancel")}
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {tr(isCustomer ? "Record receipt" : "Record payment")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
