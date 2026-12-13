"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { NumberInput } from "@/components/shared/number-input";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { CNIC_PATTERN, PARTY_TYPE_LABELS, PHONE_PATTERN, normalisePhone } from "@/lib/domain/parties";
import type { Customer, PartyType } from "@/types/domain";

const TYPES = Object.keys(PARTY_TYPE_LABELS) as PartyType[];

const schema = z.object({
  name: z.string().trim().min(2, "Enter the contact person's name").max(80),
  businessName: z.string().trim().min(2, "Enter the business / shop name").max(100),
  phone: z.string().trim().regex(PHONE_PATTERN, "Enter a valid number, e.g. 0300-1234567"),
  altPhone: z.string().trim().refine((v) => v === "" || PHONE_PATTERN.test(v), "Enter a valid number or leave empty"),
  city: z.string().trim().min(2, "Enter the city").max(40),
  address: z.string().trim().max(200),
  type: z.enum(TYPES as [PartyType, ...PartyType[]]),
  cnic: z.string().trim().refine((v) => v === "" || CNIC_PATTERN.test(v), "CNIC must be 13 digits (12345-1234567-1)"),
  ntn: z.string().trim().max(20),
  creditLimit: z.number().min(0, "Cannot be negative"),
  paymentTermsDays: z.number().int("Whole days only").min(0).max(365),
  openingBalance: z.number(),
  notes: z.string().trim().max(300),
  status: z.enum(["ACTIVE", "ON_HOLD", "INACTIVE"]),
});

type FormValues = z.infer<typeof schema>;

export function CustomerForm({ customer }: { customer?: Customer }) {
  const router = useRouter();
  const { state, derived, actions } = useData();
  const isEdit = !!customer;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      name: customer?.name ?? "",
      businessName: customer?.businessName ?? "",
      phone: customer?.phone ?? "",
      altPhone: customer?.altPhone ?? "",
      city: customer?.city ?? state.settings.city,
      address: customer?.address ?? "",
      type: customer?.type ?? "RETAIL",
      cnic: customer?.cnic ?? "",
      ntn: customer?.ntn ?? "",
      creditLimit: customer?.creditLimit ?? 0,
      paymentTermsDays: customer?.paymentTermsDays ?? 30,
      openingBalance: customer?.openingBalance ?? 0,
      notes: customer?.notes ?? "",
      status: customer?.status ?? "ACTIVE",
    },
  });
  const { register, control, handleSubmit, watch, formState } = form;
  const errors = formState.errors;

  const phone = watch("phone");
  const duplicate = useMemo(() => {
    const n = normalisePhone(phone);
    if (n.length < 10) return undefined;
    return state.customers.find((c) => c.id !== customer?.id && normalisePhone(c.phone) === n);
  }, [phone, state.customers, customer?.id]);

  const onSubmit = handleSubmit((v) => {
    if (isEdit && customer) {
      // Opening balance is fixed once the account exists; it is part of the ledger.
      const { openingBalance: _ignored, ...patch } = v;
      void _ignored;
      actions.updateCustomer(customer.id, patch);
      toast.success("Customer updated (demo)");
      router.push(`/customers/${customer.id}`);
    } else {
      const id = actions.addCustomer({ ...v, openingDate: DEMO_TODAY, isWalkIn: false });
      toast.success("Customer added (demo)", { description: "Saved in this browser session only." });
      router.push(`/customers/${id}`);
    }
  });

  const balance = customer ? (derived.receivables.byCustomer.get(customer.id)?.balance ?? 0) : 0;

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <SectionCard title="Customer details">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Business / shop name" htmlFor="c-biz" required error={errors.businessName?.message}>
              <Input id="c-biz" {...register("businessName")} />
            </Field>
            <Field label="Contact person" htmlFor="c-name" required error={errors.name?.message}>
              <Input id="c-name" {...register("name")} />
            </Field>
            <Field label="Mobile number" htmlFor="c-phone" required error={errors.phone?.message} hint={duplicate ? undefined : "Used for payment reminders (WhatsApp/SMS planned)."}>
              <Input id="c-phone" inputMode="tel" placeholder="0300-1234567" {...register("phone")} />
            </Field>
            <Field label="Other phone" htmlFor="c-alt" error={errors.altPhone?.message}>
              <Input id="c-alt" inputMode="tel" {...register("altPhone")} />
            </Field>
            {duplicate && (
              <InfoNote tone="warning" className="md:col-span-2">
                This number is already used by <Link className="font-medium underline" href={`/customers/${duplicate.id}`}>{duplicate.businessName}</Link>. Make sure you are not creating a duplicate khata.
              </InfoNote>
            )}
            <Field label="Customer type" htmlFor="c-type">
              <Controller
                control={control}
                name="type"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="c-type" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TYPES.map((t) => <SelectItem key={t} value={t}>{PARTY_TYPE_LABELS[t]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field label="City" htmlFor="c-city" required error={errors.city?.message}>
              <Input id="c-city" {...register("city")} />
            </Field>
            <Field label="Address" htmlFor="c-addr" className="md:col-span-2" error={errors.address?.message}>
              <Input id="c-addr" {...register("address")} />
            </Field>
            <Field label="CNIC" htmlFor="c-cnic" error={errors.cnic?.message} hint="Optional. Stored for credit customers only; shown masked to non-owners.">
              <Input id="c-cnic" placeholder="12345-1234567-1" {...register("cnic")} />
            </Field>
            <Field label="NTN" htmlFor="c-ntn" error={errors.ntn?.message}>
              <Input id="c-ntn" {...register("ntn")} />
            </Field>
            <Field label="Notes" htmlFor="c-notes" className="md:col-span-2">
              <Textarea id="c-notes" rows={2} {...register("notes")} />
            </Field>
          </div>
        </SectionCard>
      </div>

      <div className="space-y-4 xl:sticky xl:top-16">
        <SectionCard title="Credit (khata)">
          <div className="space-y-3">
            <Field label="Credit limit (Rs)" htmlFor="c-limit" error={errors.creditLimit?.message} hint="0 = no limit set. Billing warns when a sale would exceed it.">
              <Controller control={control} name="creditLimit" render={({ field }) => <NumberInput id="c-limit" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} />} />
            </Field>
            <Field label="Payment terms (days)" htmlFor="c-terms" error={errors.paymentTermsDays?.message}>
              <Controller control={control} name="paymentTermsDays" render={({ field }) => <NumberInput id="c-terms" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} decimals={0} />} />
            </Field>
            {!isEdit ? (
              <Field label="Opening balance (Rs)" htmlFor="c-open" error={errors.openingBalance?.message} hint="Amount the customer already owes from the old register. Use a minus sign for an advance.">
                <Controller control={control} name="openingBalance" render={({ field }) => <NumberInput id="c-open" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} allowNegative />} />
              </Field>
            ) : (
              <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                Current balance: <strong className="num">Rs {balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong>
                <p className="mt-0.5 text-muted-foreground">The balance comes from the ledger and cannot be edited. Corrections are made with documents (payment, return, credit note).</p>
              </div>
            )}
            <Field label="Account status" htmlFor="c-status">
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="c-status" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ACTIVE">Active</SelectItem>
                      <SelectItem value="ON_HOLD">On hold (cash sales only)</SelectItem>
                      <SelectItem value="INACTIVE">Inactive (hidden from billing)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>
        </SectionCard>
        <div className="flex gap-2">
          <Button type="submit" className="flex-1">{isEdit ? "Save changes" : "Add customer"}</Button>
          <Button type="button" variant="outline" asChild>
            <Link href={isEdit && customer ? `/customers/${customer.id}` : "/customers"}>Cancel</Link>
          </Button>
        </div>
        {Object.keys(errors).length > 0 && <p role="alert" className="text-xs text-destructive">Please fix the highlighted fields.</p>}
      </div>
    </form>
  );
}
