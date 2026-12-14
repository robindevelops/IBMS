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
import { balanceOf } from "@/lib/domain/journal";

const schema = z
  .object({
    fromAccountId: z.string().min(1, "Choose the account money leaves"),
    toAccountId: z.string().min(1, "Choose the account money goes to"),
    amount: z.number({ error: "Enter an amount" }).positive("Amount must be greater than zero").max(100_000_000, "Amount looks too large"),
    date: z.string().min(1, "Choose a date").refine((d) => d <= DEMO_TODAY, "Date can't be in the future"),
    reference: z.string().trim().max(60),
    notes: z.string().trim().max(200),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, { path: ["toAccountId"], message: "Choose a different account" });

type FormValues = z.infer<typeof schema>;

/**
 * Move money between the business's own accounts (cash deposit, withdrawal,
 * petty-cash top-up). The source account must hold enough on the transfer date.
 */
export function TransferDialog({ trigger, defaultFromId }: { trigger: ReactNode; defaultFromId?: string }) {
  const { state, derived, actions } = useData();
  const [open, setOpen] = useState(false);
  const defaults = (): FormValues => ({ fromAccountId: defaultFromId ?? "acc-cash", toAccountId: defaultFromId === "acc-bank-1" ? "acc-cash" : "acc-bank-1", amount: 0, date: DEMO_TODAY, reference: "", notes: "" });
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: defaults() });
  const from = form.watch("fromAccountId");
  const to = form.watch("toAccountId");
  const amount = form.watch("amount");
  const date = form.watch("date");
  const fromAccount = derived.accountById.get(from);
  const available = fromAccount ? balanceOf(derived.journal, fromAccount.code, { to: date || DEMO_TODAY }) : 0;
  const short = Number.isFinite(amount) && amount > available;

  const onSubmit = form.handleSubmit((v) => {
    if (v.amount > available) {
      form.setError("amount", { message: `Only Rs ${available.toLocaleString("en-US")} available on ${v.date}` });
      return;
    }
    actions.addTransfer({ date: v.date, fromAccountId: v.fromAccountId, toAccountId: v.toAccountId, amount: v.amount, reference: v.reference, notes: v.notes });
    toast.success("Transfer recorded (demo)", { description: "Saved in this browser session only. Both account balances have been recalculated." });
    setOpen(false);
  });

  const accountSelect = (id: string, value: string, onChange: (v: string) => void) => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder="Choose account" />
      </SelectTrigger>
      <SelectContent>
        {state.moneyAccounts.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            {a.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) form.reset(defaults());
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Transfer between accounts</DialogTitle>
          <DialogDescription>For example: depositing the day&apos;s cash into the bank, or topping up petty cash.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="From" htmlFor="trf-from" error={form.formState.errors.fromAccountId?.message} hint={fromAccount ? <>Available: <Money value={available} decimals={0} /></> : undefined}>
              {accountSelect("trf-from", from, (v) => form.setValue("fromAccountId", v, { shouldValidate: form.formState.isSubmitted }))}
            </Field>
            <Field label="To" htmlFor="trf-to" error={form.formState.errors.toAccountId?.message}>
              {accountSelect("trf-to", to, (v) => form.setValue("toAccountId", v, { shouldValidate: form.formState.isSubmitted }))}
            </Field>
            <Field label="Amount (Rs)" htmlFor="trf-amount" required error={form.formState.errors.amount?.message}>
              <Input id="trf-amount" type="number" inputMode="decimal" step="0.01" className="num" {...form.register("amount", { valueAsNumber: true })} />
            </Field>
            <Field label="Date" htmlFor="trf-date" error={form.formState.errors.date?.message}>
              <Input id="trf-date" type="date" max={DEMO_TODAY} {...form.register("date")} />
            </Field>
            <Field label="Reference (deposit slip / cheque #)" htmlFor="trf-ref" className="sm:col-span-2">
              <Input id="trf-ref" placeholder="Optional" {...form.register("reference")} />
            </Field>
            <Field label="Notes" htmlFor="trf-notes" className="sm:col-span-2">
              <Textarea id="trf-notes" rows={2} {...form.register("notes")} />
            </Field>
          </div>
          {short && <InfoNote tone="warning">The amount is more than the balance of {fromAccount?.name} on this date. Accounts cannot go below zero.</InfoNote>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Record transfer (demo)</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
