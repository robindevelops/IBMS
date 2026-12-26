"use client";

import { useState } from "react";
import { ArrowLeftRight, MapPin, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field } from "@/components/shared/form-field";
import { FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useData } from "@/lib/data/store";
import { round2 } from "@/lib/domain/money";
import { stockValue } from "@/lib/domain/stock";
import type { Warehouse } from "@/types/domain";

const KIND_LABELS: Record<Warehouse["kind"], string> = { SHOP: "Shop floor", GODOWN: "Godown / store", DAMAGED: "Damaged stock", MACHINE_AREA: "Machine area" };

export function WarehousesView() {
  const { state, derived } = useData();
  const stock = state.products.filter((p) => p.kind === "STOCK");

  return (
    <>
      <PageHeader
        title="Warehouses"
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Warehouses" }]}
        description="Locations where stock is kept. Stock is tracked separately for each."
        actions={
          <>
            <FutureFeatureButton feature="Stock transfers between warehouses">
              <ArrowLeftRight /> Transfer stock
            </FutureFeatureButton>
            <WarehouseDialog />
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {state.warehouses.map((w) => {
          let value = 0;
          let items = 0;
          const top: Array<{ name: string; value: number }> = [];
          for (const p of stock) {
            const q = derived.stockByWarehouse.get(`${p.id}|${w.id}`)?.qty ?? 0;
            if (q <= 0) continue;
            items++;
            const v = stockValue(p, q);
            value += v;
            top.push({ name: p.name, value: v });
          }
          top.sort((a, b) => b.value - a.value);
          return (
            <SectionCard key={w.id} title={<span className="flex items-center gap-2">{w.name} <span className="num text-xs font-normal text-muted-foreground">{w.code}</span></span>} action={<StatusBadge status={w.isActive ? "ACTIVE" : "INACTIVE"} />}>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin className="size-3.5" /> {w.address} · {KIND_LABELS[w.kind]}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 border-y py-3">
                <div>
                  <div className="text-xs text-muted-foreground">Stock value</div>
                  <Money value={round2(value)} decimals={0} className="text-lg font-semibold" />
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Items in stock</div>
                  <div className="num text-lg font-semibold">{items}</div>
                </div>
              </div>
              <p className="mt-3 mb-1 text-xs font-medium text-muted-foreground">Highest value items</p>
              {top.length === 0 ? (
                <p className="text-xs text-muted-foreground">No stock here.</p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {top.slice(0, 4).map((t) => (
                    <li key={t.name} className="flex justify-between gap-2">
                      <span className="truncate">{t.name}</span>
                      <Money value={t.value} decimals={0} className="text-muted-foreground" />
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          );
        })}
      </div>
      <InfoNote className="mt-4">Moving stock between the shop and the godown needs a transfer document so both locations stay correct. Transfers are planned with the backend; until then demo stock is received into the warehouse chosen on each purchase.</InfoNote>
    </>
  );
}

function WarehouseDialog() {
  const { state, actions } = useData();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<Warehouse["kind"]>("GODOWN");
  const [address, setAddress] = useState("");
  const [attempted, setAttempted] = useState(false);
  const codeTaken = state.warehouses.some((w) => w.code.toUpperCase() === code.trim().toUpperCase());
  const errors = { name: name.trim().length < 2 ? "Enter a name" : undefined, code: !/^[A-Za-z0-9]{2,6}$/.test(code.trim()) ? "2–6 letters or numbers" : codeTaken ? "Code already used" : undefined };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setName(""); setCode(""); setAddress(""); setAttempted(false); } }}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8">
          <Plus /> Add warehouse
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add warehouse</DialogTitle>
          <DialogDescription>Saved in this browser session only (demo).</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="wh-name" required error={attempted ? errors.name : undefined}>
            <Input id="wh-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Short code" htmlFor="wh-code" required error={attempted ? errors.code : undefined}>
            <Input id="wh-code" className="uppercase" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} />
          </Field>
          <Field label="Type" htmlFor="wh-kind" className="sm:col-span-2">
            <Select value={kind} onValueChange={(v) => setKind(v as Warehouse["kind"])}>
              <SelectTrigger id="wh-kind" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(KIND_LABELS).map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Address / location" htmlFor="wh-addr" className="col-span-2">
            <Input id="wh-addr" value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            onClick={() => {
              setAttempted(true);
              if (errors.name || errors.code) return;
              actions.addWarehouse({ name: name.trim(), code: code.trim().toUpperCase(), kind, address: address.trim(), isActive: true });
              toast.success("Warehouse added (demo)");
              setOpen(false);
            }}
          >
            Add warehouse
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
