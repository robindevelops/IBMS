"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Field } from "@/components/shared/form-field";
import { InfoNote } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { api, errorMessage } from "@/lib/api/client";
import { rs, sumRs } from "@/lib/api/money";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import type { MoneyAccount } from "@/lib/api/types";
import { Loaded } from "./common";
import { tr } from "@/lib/i18n";

const KIND_LABELS: Record<MoneyAccount["kind"], string> = { CASH: "Cash", BANK: "Bank account", WALLET: "Mobile wallet" };

/** Where received money goes. Cash in Shop exists from the start; banks and wallets are added with their real names. */
export function MoneyAccountsView() {
  const state = useApi<{ accounts: MoneyAccount[] }>("/accounts/money");
  const canManage = useCan("accounts.manage");
  const columns: Column<MoneyAccount>[] = [
    { id: "name", header: "Account", cell: (a) => <div><div className="font-medium">{tr(a.name)}</div><div className="num text-xs text-muted-foreground">{tr(a.code)}</div></div>, sortValue: (a) => a.code },
    { id: "kind", header: "Type", cell: (a) => KIND_LABELS[a.kind], sortValue: (a) => a.kind },
    { id: "balance", header: "Balance", cell: (a) => <Money value={rs(a.balance)} />, sortValue: (a) => rs(a.balance), align: "right" },
  ];
  return (
    <>
      <PageHeader title={tr("Cash & Bank Accounts")} description={tr("Where the shop's money is: cash in the shop, banks and wallets. Cash and bank are always kept separate.")} actions={canManage && <AddAccountDialog />} />
      <Loaded state={state}>
        {({ accounts }) => (
          <>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatCard label={tr("Cash")} value={<Money value={sumRs(accounts.filter((a) => a.kind === "CASH"), (a) => a.balance)} decimals={0} />} hint={tr("In the books")} />
              <StatCard label={tr("Banks")} value={<Money value={sumRs(accounts.filter((a) => a.kind === "BANK"), (a) => a.balance)} decimals={0} />} hint={tr(`${accounts.filter((a) => a.kind === "BANK").length} accounts`)} />
              <StatCard label={tr("Wallets")} value={<Money value={sumRs(accounts.filter((a) => a.kind === "WALLET"), (a) => a.balance)} decimals={0} />} hint={tr("JazzCash, EasyPaisa")} />
            </div>
            <InfoNote className="mb-3">{tr("Balances in the books: payments received, minus money out recorded in the Daily Cash Book (expenses, cash the owner took, cash moved to the bank). Count the drawer each evening in the Daily Cash Book to compare.")}</InfoNote>
            <DataTable data={accounts} columns={columns} getRowId={(a) => a.id} defaultSort={{ id: "name" }} emptyTitle={tr("No accounts")} />
          </>
        )}
      </Loaded>
    </>
  );
}

function AddAccountDialog() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"BANK" | "WALLET">("BANK");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/accounts/money", { method: "POST", body: { kind, name: name.trim() } });
      refreshAll();
      toast.success(tr(`${name.trim()} added`));
      setOpen(false);
      setName("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8"><Plus /> {tr("Add bank or wallet")}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Add a bank account or wallet")}</DialogTitle>
          <DialogDescription>{tr("Use the name you recognise, e.g. the bank and the last 4 digits of the account. Don't enter the full account number here.")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
          <Field label={tr("Type")} htmlFor="ma-kind">
            <Select value={kind} onValueChange={(k) => setKind(k as "BANK" | "WALLET")}>
              <SelectTrigger id="ma-kind" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="BANK">{tr("Bank account")}</SelectItem>
                <SelectItem value="WALLET">{tr("Mobile wallet")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label={tr("Name")} htmlFor="ma-name">
            <Input id="ma-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr(kind === "BANK" ? "e.g. Bank current a/c …1234" : "e.g. JazzCash shop number")} autoFocus />
          </Field>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{tr("Cancel")}</Button>
          <Button onClick={() => void save()} disabled={busy || name.trim().length < 2}>{tr("Add account")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
