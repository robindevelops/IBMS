"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Calculator } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { useData } from "@/lib/data/store";
import { UNIT_LABELS } from "@/lib/domain/format";
import { round2 } from "@/lib/domain/money";
import { theoreticalSheetWeightKg } from "@/lib/domain/stock";
import type { Product, UnitCode } from "@/types/domain";

const UNIT_CODES = Object.keys(UNIT_LABELS) as UnitCode[];

const optionalPositive = z.number().min(0, "Cannot be negative").nullable();

function makeSchema(existingSkus: Set<string>) {
  return z
    .object({
      name: z.string().trim().min(3, "Enter a product name (at least 3 characters)").max(120),
      sku: z
        .string()
        .trim()
        .min(2, "Enter a SKU / item code")
        .max(40)
        .regex(/^[A-Za-z0-9\-_.]+$/, "Use letters, numbers and - _ . only")
        .refine((v) => !existingSkus.has(v.toUpperCase()), "This SKU is already used by another product"),
      barcode: z.string().trim().max(40),
      categoryId: z.string().min(1, "Choose a category"),
      brand: z.string().trim().max(60),
      material: z.string().trim().max(80),
      description: z.string().trim().max(500),
      thicknessMm: optionalPositive,
      gauge: z.string().trim().max(10),
      widthFt: optionalPositive,
      lengthFt: optionalPositive,
      weightKgPerUnit: optionalPositive,
      stockUnit: z.enum(UNIT_CODES as [UnitCode, ...UnitCode[]]),
      tracksWeight: z.boolean(),
      priceBasis: z.enum(["UNIT", "KG"]),
      purchasePrice: z.number().min(0, "Cannot be negative"),
      sellingPrice: z.number().positive("Enter the selling price"),
      minStock: z.number().min(0, "Cannot be negative"),
      defaultWarehouseId: z.string().min(1, "Choose a warehouse"),
      supplierId: z.string(),
      isActive: z.boolean(),
    })
    .superRefine((v, ctx) => {
      if (v.priceBasis === "KG" && !v.tracksWeight) ctx.addIssue({ code: "custom", path: ["tracksWeight"], message: "Items sold per kg must track weight" });
      if (v.tracksWeight && !(v.weightKgPerUnit && v.weightKgPerUnit > 0)) ctx.addIssue({ code: "custom", path: ["weightKgPerUnit"], message: "Enter the standard weight per unit (used to estimate weight on bills)" });
      if (v.sellingPrice > 0 && v.purchasePrice > v.sellingPrice) ctx.addIssue({ code: "custom", path: ["sellingPrice"], message: "Selling price is below the purchase price" });
    });
}

type FormValues = z.infer<ReturnType<typeof makeSchema>>;

function toValues(p?: Product): FormValues {
  return {
    name: p?.name ?? "",
    sku: p?.sku ?? "",
    barcode: p?.barcode ?? "",
    categoryId: p?.categoryId ?? "",
    brand: p?.brand ?? "",
    material: p?.material ?? "",
    description: p?.description ?? "",
    thicknessMm: p?.thicknessMm ?? null,
    gauge: p?.gauge ?? "",
    widthFt: p?.widthFt ?? null,
    lengthFt: p?.lengthFt ?? null,
    weightKgPerUnit: p?.weightKgPerUnit ?? null,
    stockUnit: p?.stockUnit ?? "PCS",
    tracksWeight: p?.tracksWeight ?? false,
    priceBasis: p?.priceBasis ?? "UNIT",
    purchasePrice: p?.purchasePrice ?? 0,
    sellingPrice: p?.sellingPrice ?? 0,
    minStock: p?.minStock ?? 0,
    defaultWarehouseId: p?.defaultWarehouseId ?? "wh-shop",
    supplierId: p?.supplierId ?? "",
    isActive: p?.isActive ?? true,
  };
}

/**
 * Product form for adding and editing. Which dimension fields appear depends on
 * the category's attributes (sheets: thickness/gauge/size; trailer parts: material
 * and weight). Sheet weight can be calculated from size and thickness.
 */
export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const { state, derived, actions } = useData();
  const isEdit = !!product;

  const existingSkus = useMemo(() => new Set(state.products.filter((p) => p.id !== product?.id).map((p) => p.sku.toUpperCase())), [state.products, product?.id]);
  const schema = useMemo(() => makeSchema(existingSkus), [existingSkus]);

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: toValues(product), mode: "onTouched" });
  const { register, control, handleSubmit, watch, setValue, formState } = form;
  const errors = formState.errors;

  const categoryId = watch("categoryId");
  const category = derived.categoryById.get(categoryId);
  const attrs = new Set(category?.attributes ?? []);
  const [thickness, width, length, purchasePrice, sellingPrice, priceBasis, stockUnit] = watch(["thicknessMm", "widthFt", "lengthFt", "purchasePrice", "sellingPrice", "priceBasis", "stockUnit"]);
  const canCalcWeight = !!(thickness && width && length);
  const margin = sellingPrice > 0 ? ((sellingPrice - purchasePrice) / sellingPrice) * 100 : null;

  const categories = state.categories.filter((c) => c.id !== "cat-services");
  const parents = categories.filter((c) => !c.parentId);

  const onSubmit = handleSubmit((v) => {
    const clean = {
      ...v,
      sku: v.sku.toUpperCase(),
      thicknessMm: v.thicknessMm || null,
      widthFt: v.widthFt || null,
      lengthFt: v.lengthFt || null,
      weightKgPerUnit: v.weightKgPerUnit || null,
      supplierId: v.supplierId || null,
    };
    if (isEdit && product) {
      actions.updateProduct(product.id, clean);
      toast.success("Product updated (demo)", { description: "Changes apply to future bills only; posted invoices keep their original details." });
      router.push(`/inventory/products/${product.id}`);
    } else {
      // Average cost is kept per stock unit; per-kg items convert using the standard weight.
      const avgCost = v.priceBasis === "KG" ? round2(v.purchasePrice * (v.weightKgPerUnit ?? 0)) : v.purchasePrice;
      const id = actions.addProduct({ ...clean, avgCost, kind: "STOCK" });
      toast.success("Product added (demo)", { description: "Saved in this browser session only. Add stock through a purchase or a stock adjustment." });
      router.push(`/inventory/products/${id}`);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <SectionCard title="Basic information">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Product name" htmlFor="p-name" required error={errors.name?.message} className="md:col-span-2" hint="Include the key size so it is easy to find, e.g. “GP Sheet 24g 4×8 ft”.">
              <Input id="p-name" {...register("name")} />
            </Field>
            <Field label="SKU / item code" htmlFor="p-sku" required error={errors.sku?.message}>
              <Input id="p-sku" className="uppercase" {...register("sku")} />
            </Field>
            <Field label="Barcode" htmlFor="p-barcode" error={errors.barcode?.message} hint="Optional. Scanning it in billing adds the item.">
              <Input id="p-barcode" {...register("barcode")} />
            </Field>
            <Field label="Category" htmlFor="p-cat" required error={errors.categoryId?.message}>
              <Controller
                control={control}
                name="categoryId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="p-cat" className="w-full">
                      <SelectValue placeholder="Choose category" />
                    </SelectTrigger>
                    <SelectContent>
                      {parents.map((p) => {
                        const kids = categories.filter((c) => c.parentId === p.id);
                        return [
                          <SelectItem key={p.id} value={p.id} className="font-medium">
                            {p.name}
                          </SelectItem>,
                          ...kids.map((k) => (
                            <SelectItem key={k.id} value={k.id} className="ps-6">
                              {k.name}
                            </SelectItem>
                          )),
                        ];
                      })}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field label="Brand / mill" htmlFor="p-brand" error={errors.brand?.message}>
              <Input id="p-brand" {...register("brand")} />
            </Field>
            <Field label="Description" htmlFor="p-desc" className="md:col-span-2" error={errors.description?.message}>
              <Textarea id="p-desc" rows={2} {...register("description")} />
            </Field>
          </div>
        </SectionCard>

        <SectionCard title="Size, material & weight" description={category ? `Fields shown for ${category.name}` : "Choose a category to see the relevant fields"}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(attrs.has("material") || !category) && (
              <Field label="Material / grade" htmlFor="p-mat" error={errors.material?.message}>
                <Input id="p-mat" placeholder="e.g. Mild steel (MS)" {...register("material")} />
              </Field>
            )}
            {attrs.has("thickness") && (
              <Field label="Thickness (mm)" htmlFor="p-thk" error={errors.thicknessMm?.message}>
                <Controller control={control} name="thicknessMm" render={({ field }) => <NumberInput id="p-thk" value={field.value} onValueChange={(v) => field.onChange(v || null)} onBlur={field.onBlur} decimals={3} />} />
              </Field>
            )}
            {attrs.has("gauge") && (
              <Field label="Gauge" htmlFor="p-gauge" error={errors.gauge?.message} hint="e.g. 24g">
                <Input id="p-gauge" {...register("gauge")} />
              </Field>
            )}
            {attrs.has("width") && (
              <Field label="Width (ft)" htmlFor="p-w" error={errors.widthFt?.message}>
                <Controller control={control} name="widthFt" render={({ field }) => <NumberInput id="p-w" value={field.value} onValueChange={(v) => field.onChange(v || null)} onBlur={field.onBlur} />} />
              </Field>
            )}
            {attrs.has("length") && (
              <Field label="Length (ft)" htmlFor="p-l" error={errors.lengthFt?.message}>
                <Controller control={control} name="lengthFt" render={({ field }) => <NumberInput id="p-l" value={field.value} onValueChange={(v) => field.onChange(v || null)} onBlur={field.onBlur} />} />
              </Field>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Stock unit" htmlFor="p-unit" required>
              <Controller
                control={control}
                name="stockUnit"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="p-unit" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {state.units.map((u) => (
                        <SelectItem key={u.code} value={u.code}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field label={`Standard weight (kg per ${UNIT_LABELS[stockUnit].toLowerCase()})`} htmlFor="p-wt" error={errors.weightKgPerUnit?.message} hint={canCalcWeight ? undefined : "For sheets, enter thickness, width and length to calculate it."}>
              <div className="flex gap-2">
                <Controller control={control} name="weightKgPerUnit" render={({ field }) => <NumberInput id="p-wt" value={field.value} onValueChange={(v) => field.onChange(v || null)} onBlur={field.onBlur} decimals={3} />} />
                {canCalcWeight && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title="Calculate from size (steel density 7,850 kg/m³)"
                    aria-label="Calculate weight from size"
                    onClick={() => {
                      const w = theoreticalSheetWeightKg(length!, width!, thickness!);
                      setValue("weightKgPerUnit", w, { shouldValidate: true, shouldDirty: true });
                      toast.message(`Theoretical weight: ${w} kg`, { description: "Mill tolerance means actual weight varies; weighed figures can be entered on each bill." });
                    }}
                  >
                    <Calculator />
                  </Button>
                )}
              </div>
            </Field>
            <Field label="Track weight on bills" error={errors.tracksWeight?.message} hint="Shows a weight column (kg) for this item on sales and purchases.">
              <Controller control={control} name="tracksWeight" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} className="mt-1.5" aria-label="Track weight" />} />
            </Field>
          </div>
        </SectionCard>

        <SectionCard title="Stock control">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Minimum stock (reorder level)" htmlFor="p-min" error={errors.minStock?.message} hint={`In ${UNIT_LABELS[stockUnit].toLowerCase()}`}>
              <Controller control={control} name="minStock" render={({ field }) => <NumberInput id="p-min" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} />} />
            </Field>
            <Field label="Default warehouse" htmlFor="p-wh">
              <Controller
                control={control}
                name="defaultWarehouseId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="p-wh" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {state.warehouses.filter((w) => w.isActive).map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field label="Main supplier" htmlFor="p-sup">
              <Controller
                control={control}
                name="supplierId"
                render={({ field }) => (
                  <Select value={field.value || "__none"} onValueChange={(v) => field.onChange(v === "__none" ? "" : v)}>
                    <SelectTrigger id="p-sup" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">None</SelectItem>
                      {state.suppliers.filter((s) => s.status === "ACTIVE").map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.businessName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>
        </SectionCard>
      </div>

      <div className="space-y-4 xl:sticky xl:top-16">
        <SectionCard title="Pricing">
          <div className="space-y-3">
            <Field label="Sold per" htmlFor="p-basis" error={errors.priceBasis?.message}>
              <Controller
                control={control}
                name="priceBasis"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => {
                      field.onChange(v);
                      if (v === "KG") setValue("tracksWeight", true, { shouldValidate: true });
                    }}
                  >
                    <SelectTrigger id="p-basis" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNIT">Per {UNIT_LABELS[stockUnit].toLowerCase()} (unit price)</SelectItem>
                      <SelectItem value="KG">Per kg (weight × rate)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field label={`Purchase price (Rs per ${priceBasis === "KG" ? "kg" : UNIT_LABELS[stockUnit].toLowerCase()})`} htmlFor="p-buy" error={errors.purchasePrice?.message}>
              <Controller control={control} name="purchasePrice" render={({ field }) => <NumberInput id="p-buy" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} />} />
            </Field>
            <Field label={`Selling price (Rs per ${priceBasis === "KG" ? "kg" : UNIT_LABELS[stockUnit].toLowerCase()})`} htmlFor="p-sell" required error={errors.sellingPrice?.message}>
              <Controller control={control} name="sellingPrice" render={({ field }) => <NumberInput id="p-sell" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} />} />
            </Field>
            {margin != null && (
              <p className="text-xs text-muted-foreground">
                Margin on list price: <span className={margin < 0 ? "font-medium text-destructive" : "font-medium text-foreground"}>{margin.toFixed(1)}%</span>
              </p>
            )}
            {isEdit && product && (
              <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
                Average cost (from purchases): <Money value={product.avgCost} className="font-medium" /> per {UNIT_LABELS[product.stockUnit].toLowerCase()}
                <p className="mt-0.5 text-muted-foreground">Calculated automatically; it cannot be edited here.</p>
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Status">
          <Controller
            control={control}
            name="isActive"
            render={({ field }) => (
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>
                  Active
                  <span className="block text-xs text-muted-foreground">Inactive products cannot be sold but keep their history.</span>
                </span>
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </label>
            )}
          />
        </SectionCard>

        {isEdit && <InfoNote>Price changes apply to new bills only. Posted invoices keep the price they were billed at.</InfoNote>}

        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={formState.isSubmitting}>
            {isEdit ? "Save changes" : "Add product"}
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link href={isEdit && product ? `/inventory/products/${product.id}` : "/inventory/products"}>Cancel</Link>
          </Button>
        </div>
        {Object.keys(errors).length > 0 && <p role="alert" className="text-xs text-destructive">Please fix the highlighted fields.</p>}
      </div>
    </form>
  );
}
