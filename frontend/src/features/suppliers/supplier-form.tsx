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
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { SectionCard } from "@/components/shared/misc";
import { NumberInput } from "@/components/shared/number-input";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { PHONE_PATTERN } from "@/lib/domain/parties";
import type { Supplier } from "@/types/domain";

const schema = z.object({
  businessName: z.string().trim().min(2, "Enter the supplier's business name").max(100),
  name: z.string().trim().min(2, "Enter the contact person").max(80),
  phone: z.string().trim().regex(PHONE_PATTERN, "Enter a valid number, e.g. 0300-1234567"),
  city: z.string().trim().min(2, "Enter the city").max(40),
  address: z.string().trim().max(200),
  ntn: z.string().trim().max(20),
  strn: z.string().trim().max(20),
  bankName: z.string().trim().max(60),
  bankAccount: z.string().trim().max(40),
  paymentTermsDays: z.number().int().min(0).max(365),
  openingBalance: z.number(),
  notes: z.string().trim().max(300),
  status: z.enum(["ACTIVE", "INACTIVE"]),
});
type FormValues = z.infer<typeof schema>;

export function SupplierForm({ supplier }: { supplier?: Supplier }) {
  const router = useRouter();
  const { actions } = useData();
  const isEdit = !!supplier;
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      businessName: supplier?.businessName ?? "",
      name: supplier?.name ?? "",
      phone: supplier?.phone ?? "",
      city: supplier?.city ?? "",
      address: supplier?.address ?? "",
      ntn: supplier?.ntn ?? "",
      strn: supplier?.strn ?? "",
      bankName: supplier?.bankName ?? "",
      bankAccount: supplier?.bankAccount ?? "",
      paymentTermsDays: supplier?.paymentTermsDays ?? 30,
      openingBalance: supplier?.openingBalance ?? 0,
      notes: supplier?.notes ?? "",
      status: supplier?.status ?? "ACTIVE",
    },
  });
  const { register, control, handleSubmit, formState } = form;
  const errors = formState.errors;

  const onSubmit = handleSubmit((v) => {
    if (isEdit && supplier) {
      const { openingBalance: _ignored, ...patch } = v;
      void _ignored;
      actions.updateSupplier(supplier.id, patch);
      toast.success("Supplier updated (demo)");
      router.push(`/suppliers/${supplier.id}`);
    } else {
      const id = actions.addSupplier({ ...v, openingDate: DEMO_TODAY });
      toast.success("Supplier added (demo)", { description: "Saved in this browser session only." });
      router.push(`/suppliers/${id}`);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <SectionCard title="Supplier details">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Business name" htmlFor="s-biz" required error={errors.businessName?.message}><Input id="s-biz" {...register("businessName")} /></Field>
          <Field label="Contact person" htmlFor="s-name" required error={errors.name?.message}><Input id="s-name" {...register("name")} /></Field>
          <Field label="Phone" htmlFor="s-phone" required error={errors.phone?.message}><Input id="s-phone" inputMode="tel" placeholder="0300-1234567" {...register("phone")} /></Field>
          <Field label="City" htmlFor="s-city" required error={errors.city?.message}><Input id="s-city" {...register("city")} /></Field>
          <Field label="Address" htmlFor="s-addr" className="md:col-span-2"><Input id="s-addr" {...register("address")} /></Field>
          <Field label="NTN" htmlFor="s-ntn"><Input id="s-ntn" {...register("ntn")} /></Field>
          <Field label="STRN (sales tax reg.)" htmlFor="s-strn"><Input id="s-strn" {...register("strn")} /></Field>
          <Field label="Bank" htmlFor="s-bank"><Input id="s-bank" {...register("bankName")} /></Field>
          <Field label="Account / IBAN" htmlFor="s-acc" hint="Shown only to owner and accountant in the real system."><Input id="s-acc" {...register("bankAccount")} /></Field>
          <Field label="Notes" htmlFor="s-notes" className="md:col-span-2"><Textarea id="s-notes" rows={2} {...register("notes")} /></Field>
        </div>
      </SectionCard>
      <div className="space-y-4 xl:sticky xl:top-16">
        <SectionCard title="Payables">
          <div className="space-y-3">
            <Field label="Payment terms (days)" htmlFor="s-terms" error={errors.paymentTermsDays?.message}>
              <Controller control={control} name="paymentTermsDays" render={({ field }) => <NumberInput id="s-terms" value={field.value} onValueChange={field.onChange} decimals={0} />} />
            </Field>
            {!isEdit && (
              <Field label="Opening balance (Rs)" htmlFor="s-open" hint="Amount we already owe this supplier. Minus = advance paid to them.">
                <Controller control={control} name="openingBalance" render={({ field }) => <NumberInput id="s-open" value={field.value} onValueChange={field.onChange} allowNegative />} />
              </Field>
            )}
            <Field label="Status" htmlFor="s-status">
              <Controller control={control} name="status" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="s-status" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="ACTIVE">Active</SelectItem><SelectItem value="INACTIVE">Inactive</SelectItem></SelectContent>
                </Select>
              )} />
            </Field>
          </div>
        </SectionCard>
        <div className="flex gap-2">
          <Button type="submit" className="flex-1">{isEdit ? "Save changes" : "Add supplier"}</Button>
          <Button type="button" variant="outline" asChild><Link href={isEdit && supplier ? `/suppliers/${supplier.id}` : "/suppliers"}>Cancel</Link></Button>
        </div>
      </div>
    </form>
  );
}
