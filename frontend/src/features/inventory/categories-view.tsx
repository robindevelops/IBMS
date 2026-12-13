"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { useData } from "@/lib/data/store";
import { round2 } from "@/lib/domain/money";
import { stockValue } from "@/lib/domain/stock";
import type { Category } from "@/types/domain";
import { cn } from "@/lib/utils";

const ATTRIBUTES: Array<{ value: Category["attributes"][number]; label: string }> = [
  { value: "thickness", label: "Thickness (mm)" },
  { value: "gauge", label: "Gauge" },
  { value: "width", label: "Width" },
  { value: "length", label: "Length" },
  { value: "weight", label: "Weight" },
  { value: "material", label: "Material" },
];

export function CategoriesView() {
  const { state, derived } = useData();

  const stats = useMemo(() => {
    const map = new Map<string, { count: number; value: number }>();
    for (const p of state.products) {
      if (p.kind !== "STOCK") continue;
      const cat = derived.categoryById.get(p.categoryId);
      for (const id of [cat?.id, cat?.parentId].filter(Boolean) as string[]) {
        const cur = map.get(id) ?? { count: 0, value: 0 };
        cur.count += 1;
        cur.value += stockValue(p, derived.stock.get(p.id)?.qty ?? 0);
        map.set(id, cur);
      }
    }
    return map;
  }, [state.products, derived]);

  const ordered = state.categories.filter((c) => !c.parentId).flatMap((p) => [p, ...state.categories.filter((c) => c.parentId === p.id)]);

  return (
    <>
      <PageHeader
        title="Categories"
        breadcrumbs={[{ label: "Inventory", href: "/inventory" }, { label: "Categories" }]}
        description="Product groups. A category decides which size fields a product has and which sales account its revenue goes to."
        actions={<CategoryDialog />}
      />
      <div className="rounded-lg border bg-card shadow-xs">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="ps-4">Category</TableHead>
              <TableHead className="hidden md:table-cell">Size fields</TableHead>
              <TableHead className="hidden lg:table-cell">Revenue account</TableHead>
              <TableHead className="text-end">Products</TableHead>
              <TableHead className="pe-4 text-end">Stock value</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ordered.map((c) => {
              const s = stats.get(c.id);
              const account = state.ledgerAccounts.find((a) => a.code === c.salesAccountCode);
              return (
                <TableRow key={c.id} className={cn(!c.parentId && "bg-muted/20")}>
                  <TableCell className={cn("ps-4", c.parentId && "ps-10")}>
                    <div className={cn(!c.parentId && "font-semibold")}>{c.name}</div>
                    <div className="text-xs text-muted-foreground">{c.description}</div>
                  </TableCell>
                  <TableCell className="hidden text-xs text-muted-foreground md:table-cell">{c.attributes.length ? c.attributes.join(", ") : "—"}</TableCell>
                  <TableCell className="hidden text-xs lg:table-cell">
                    <span className="num text-muted-foreground">{c.salesAccountCode}</span> {account?.name}
                  </TableCell>
                  <TableCell className="num text-end">{s?.count ?? 0}</TableCell>
                  <TableCell className="pe-4 text-end">
                    <Money value={round2(s?.value ?? 0)} decimals={0} hideZero />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

function CategoryDialog() {
  const { state, actions } = useData();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("__none");
  const [description, setDescription] = useState("");
  const [account, setAccount] = useState("4100");
  const [attrs, setAttrs] = useState<Category["attributes"]>(["weight"]);
  const [attempted, setAttempted] = useState(false);

  const duplicate = state.categories.some((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const error = name.trim().length < 2 ? "Enter a category name" : duplicate ? "A category with this name already exists" : undefined;
  const incomeAccounts = state.ledgerAccounts.filter((a) => a.type === "INCOME" && a.code.startsWith("41"));

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setName("");
          setParentId("__none");
          setDescription("");
          setAttrs(["weight"]);
          setAttempted(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="h-8">
          <Plus /> Add category
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add category</DialogTitle>
          <DialogDescription>Saved in this browser session only (demo).</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="cat-name" required error={attempted ? error : undefined} className="sm:col-span-2">
            <Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Parent category" htmlFor="cat-parent">
            <Select value={parentId} onValueChange={(v) => {
              setParentId(v);
              const parent = state.categories.find((c) => c.id === v);
              if (parent) {
                setAccount(parent.salesAccountCode);
                setAttrs(parent.attributes);
              }
            }}>
              <SelectTrigger id="cat-parent" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">None (top level)</SelectItem>
                {state.categories.filter((c) => !c.parentId && c.id !== "cat-services").map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Revenue account" htmlFor="cat-acc">
            <Select value={account} onValueChange={setAccount}>
              <SelectTrigger id="cat-acc" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {incomeAccounts.map((a) => (
                  <SelectItem key={a.code} value={a.code}>
                    {a.code} · {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Description" htmlFor="cat-desc" className="sm:col-span-2">
            <Textarea id="cat-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-[13px] font-medium">Size fields shown on products</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ATTRIBUTES.map((a) => (
                <div key={a.value} className="flex items-center gap-2">
                  <Checkbox
                    id={`attr-${a.value}`}
                    checked={attrs.includes(a.value)}
                    onCheckedChange={(c) => setAttrs((cur) => (c ? [...cur, a.value] : cur.filter((x) => x !== a.value)))}
                  />
                  <Label htmlFor={`attr-${a.value}`} className="font-normal">
                    {a.label}
                  </Label>
                </div>
              ))}
            </div>
          </fieldset>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              setAttempted(true);
              if (error) return;
              actions.addCategory({ name: name.trim(), parentId: parentId === "__none" ? null : parentId, description: description.trim(), salesAccountCode: account, attributes: attrs });
              toast.success("Category added (demo)");
              setOpen(false);
            }}
          >
            Add category
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
