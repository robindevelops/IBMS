"use client";

import { useState } from "react";
import { Check, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { InfoNote } from "@/components/shared/misc";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { api, errorMessage } from "@/lib/api/client";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import { productLabel, type Product } from "@/lib/api/types";
import { Loaded } from "./common";
import { tr } from "@/lib/i18n";

const RATE = /^\d*\.?\d{0,6}$/;

/** Most of the shop's goods are sold by weight; some are sold as they are (per piece). */
const SALE_UNITS = [
  { unit: "kg", label: "By weight (kg)" },
  { unit: "piece", label: "By piece" },
  { unit: "foot", label: "Per foot" },
  { unit: "sheet", label: "Per sheet" },
];
const unitLabel = (unit: string) => (unit === "kg" ? "By weight (kg)" : unit === "piece" ? "By piece" : `Per ${unit}`);

function rateText(p: Product) {
  return p.rate === null ? null : Number(p.rate).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

/** Today's rate for one item, changed in place. */
function RateCell({ p, canManage }: { p: Product; canManage: boolean }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const v = value.replace(/\.$/, "");
    setBusy(true);
    try {
      await api(`/products/${p.id}`, { method: "PATCH", body: { version: p.version, rate: v === "" ? null : v } });
      refreshAll();
      toast.success(tr(`${productLabel(p)}: rate ${v === "" ? "cleared" : `Rs ${Number(v).toLocaleString("en-US")} per ${p.unit}`}`), { description: tr("Old bills keep the rate they were written with.") });
      setEditing(false);
    } catch (e) {
      toast.error(tr("Rate not saved"), { description: tr(errorMessage(e)) });
    } finally {
      setBusy(false);
    }
  };
  if (editing) {
    return (
      <form
        className="flex items-center justify-end gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Input autoFocus aria-label={tr(`Rate for ${productLabel(p)}`)} inputMode="decimal" className="num h-8 w-24 text-end" value={value} onChange={(e) => RATE.test(e.target.value) && setValue(e.target.value)} />
        <Button type="submit" size="icon-sm" disabled={busy} aria-label={tr("Save rate")}><Check /></Button>
        <Button type="button" size="icon-sm" variant="ghost" onClick={() => setEditing(false)} aria-label={tr("Cancel")}><X /></Button>
      </form>
    );
  }
  const text = rateText(p);
  return (
    <div className="flex items-center justify-end gap-1">
      {text === null ? <span className="text-xs text-muted-foreground">{tr("Not set")}</span> : <span className="num">{tr("Rs")} {tr(text)}<span className="text-xs text-muted-foreground"> / {tr(p.unit)}</span></span>}
      {canManage && (
        <Button type="button" size="icon-sm" variant="ghost" aria-label={tr(`Change rate for ${productLabel(p)}`)} onClick={() => { setValue(p.rate === null ? "" : String(Number(p.rate))); setEditing(true); }}>
          <Pencil />
        </Button>
      )}
    </div>
  );
}

/** The shop's item list with today's rates. Picked from when writing a bill. */
export function ItemsView() {
  const [showHidden, setShowHidden] = useState(false);
  const state = useApi<{ products: Product[] }>(`/products${showHidden ? "?all=true" : ""}`);
  const canManage = useCan("products.manage");

  const columns: Column<Product>[] = [
    {
      id: "item",
      header: "Item",
      cell: (p) => (
        <div>
          <div className="font-medium">{tr(p.name)}{p.size && <span className="text-muted-foreground"> · {tr(p.size)}</span>}</div>
          {p.nameUr && <div className="text-xs text-muted-foreground"><span dir="rtl">{tr(p.nameUr)}</span></div>}
        </div>
      ),
      sortValue: (p) => productLabel(p),
    },
    { id: "unit", header: "Sold by", cell: (p) => <span className="text-sm">{tr(unitLabel(p.unit))}</span>, sortValue: (p) => p.unit, hideBelow: "md" },
    { id: "rate", header: "Today's rate", cell: (p) => <RateCell p={p} canManage={canManage} />, sortValue: (p) => (p.rate === null ? -1 : Number(p.rate)), align: "right" },
    {
      id: "updated",
      header: "Rate changed",
      cell: (p) => <span className="text-xs text-muted-foreground">{tr(p.rateUpdatedAt ? new Date(p.rateUpdatedAt).toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", day: "2-digit", month: "short", year: "numeric" }) : "—")}</span>,
      hideBelow: "lg",
    },
    ...(canManage ? [{ id: "actions", header: "", cell: (p: Product) => <ItemDialog product={p} />, align: "right" as const }] : []),
  ];

  return (
    <>
      <PageHeader
        title={tr("Items & Rates")}
        description={tr("What the shop sells, with today's rate. Most items are sold by weight (rate per kg); set an item to “By piece” if it's sold as it is. Pick these when writing a bill; anything else can still be typed in.")}
        actions={canManage && <ItemDialog />}
      />
      <Loaded state={state}>
        {({ products }) => {
          const unset = products.filter((p) => p.isActive && p.rate === null).length;
          return (
            <>
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <StatCard label={tr("Items")} value={products.filter((p) => p.isActive).length} hint={tr("On the list for bills")} />
                <StatCard label={tr("Rate not set")} value={unset} emphasis={unset ? "danger" : undefined} hint={tr("Set today's rate, or type it on each bill")} />
              </div>
              {unset > 0 && (
                <InfoNote className="mb-4">
                  {tr("These items came from your website's product list (names and sizes only). The website's prices were from July 2026, so no rates were copied: set today's rate with the pencil button.")}
                </InfoNote>
              )}
              <DataTable
                data={products}
                columns={columns}
                getRowId={(p) => p.id}
                pageSize={50}
                searchPlaceholder={tr("Search item or size…")}
                searchText={(p) => `${productLabel(p)} ${p.nameUr ?? ""}`}
                toolbar={
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={showHidden} onCheckedChange={setShowHidden} /> {tr("Show hidden items")}
                  </label>
                }
              />
            </>
          );
        }}
      </Loaded>
    </>
  );
}

/** Add an item, or change one (name, size, unit, hide from bills). */
function ItemDialog({ product }: { product?: Product }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(product?.name ?? "");
  const [nameUr, setNameUr] = useState(product?.nameUr ?? "");
  const [size, setSize] = useState(product?.size ?? "");
  const [unit, setUnit] = useState(product?.unit ?? "kg");
  const [rate, setRate] = useState(product?.rate ? String(Number(product.rate)) : "");
  const [active, setActive] = useState(product?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const body = { name: name.trim(), nameUr: nameUr.trim() || null, size: size.trim() || null, unit: unit.trim() || "kg", rate: rate.replace(/\.$/, "") || null, isActive: active };
    try {
      if (product) await api(`/products/${product.id}`, { method: "PATCH", body: { version: product.version, ...body } });
      else await api("/products", { method: "POST", body });
      refreshAll();
      toast.success(tr(product ? "Item updated" : `${productLabel(body)} added`));
      setOpen(false);
      if (!product) {
        setName("");
        setNameUr("");
        setSize("");
        setRate("");
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {product ? (
          <Button variant="ghost" size="sm" className="h-8">{tr("Edit")}</Button>
        ) : (
          <Button size="sm" className="h-8"><Plus /> {tr("Add item")}</Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr(product ? `Edit ${productLabel(product)}` : "Add an item")}</DialogTitle>
          <DialogDescription>{tr("Changing an item never changes bills already written.")}</DialogDescription>
        </DialogHeader>
        <form
          id="item-form"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label={tr("Name")} htmlFor="item-name" required><Input id="item-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("e.g. Angle Iron")} /></Field>
          <Field label={tr("Name in Urdu")} htmlFor="item-ur"><Input id="item-ur" dir="rtl" value={nameUr} onChange={(e) => setNameUr(e.target.value)} /></Field>
          <Field label={tr("Size / thickness")} htmlFor="item-size"><Input id="item-size" value={size} onChange={(e) => setSize(e.target.value)} placeholder={tr("e.g. 2 inch, 5mm")} /></Field>
          <Field label={tr("Sold by")} htmlFor="item-unit" className="sm:col-span-2" hint={tr("By weight: the bill quantity is the weight. By piece: the number of pieces.")}>
            <div className="flex flex-wrap gap-1.5">
              {SALE_UNITS.map((u) => (
                <Button key={u.unit} type="button" size="sm" variant={unit === u.unit ? "default" : "outline"} className="h-7" onClick={() => setUnit(u.unit)}>{tr(u.label)}</Button>
              ))}
            </div>
            <Input id="item-unit" className="mt-1.5" value={unit} onChange={(e) => setUnit(e.target.value)} aria-label={tr("Unit")} placeholder={tr("or type another unit")} />
          </Field>
          <Field label={tr("Today's rate (Rs)")} htmlFor="item-rate" hint={tr("Leave empty to type it on each bill")}><Input id="item-rate" inputMode="decimal" className="num" value={rate} onChange={(e) => RATE.test(e.target.value) && setRate(e.target.value)} /></Field>
          {product && (
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <Switch checked={active} onCheckedChange={setActive} /> {tr("Show on bills")}
            </label>
          )}
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        <DialogFooter>
          <Button type="submit" form="item-form" disabled={busy || !name.trim()}>{tr(product ? "Save" : "Add item")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
