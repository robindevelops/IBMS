"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form-field";
import { InfoNote } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY, addDays } from "@/lib/domain/dates";
import type { MachineMaintenance } from "@/types/domain";

/**
 * Log maintenance for a machine (or complete a scheduled one when `record` is given).
 * Costs here are a log only; they reach the accounts when paid as an expense.
 */
export function MaintenanceDialog({ trigger, machineId: fixedMachineId, record }: { trigger: ReactNode; machineId?: string; record?: MachineMaintenance }) {
  const { state, actions } = useData();
  const [open, setOpen] = useState(false);
  const completing = !!record;
  const init = () => ({
    machineId: record?.machineId ?? fixedMachineId ?? state.machines[0]?.id ?? "",
    date: record ? (record.date > DEMO_TODAY ? DEMO_TODAY : record.date) : DEMO_TODAY,
    kind: record?.kind ?? ("PREVENTIVE" as MachineMaintenance["kind"]),
    description: record?.description ?? "",
    downtimeHours: record?.downtimeHours ?? 0,
    partsCost: record?.partsCost ?? 0,
    labourCost: record?.labourCost ?? 0,
    performedBy: record?.performedBy ?? "",
    scheduled: false,
    setMachineStatus: false,
  });
  const [v, setV] = useState(init);
  const [attempted, setAttempted] = useState(false);
  const set = <K extends keyof ReturnType<typeof init>>(k: K, value: ReturnType<typeof init>[K]) => setV((s) => ({ ...s, [k]: value }));

  const errors: Partial<Record<string, string>> = {};
  if (!v.machineId) errors.machineId = "Choose the machine";
  if (v.description.trim().length < 4) errors.description = "Describe the work done";
  if (!v.performedBy.trim()) errors.performedBy = "Who did the work (in-house or outside mechanic)";
  if (v.scheduled && v.date <= DEMO_TODAY) errors.date = "A scheduled service must be in the future";
  if (!v.scheduled && v.date > DEMO_TODAY) errors.date = "Completed work can't be dated in the future";
  if (v.downtimeHours < 0 || v.partsCost < 0 || v.labourCost < 0) errors.cost = "Values can't be negative";

  const submit = () => {
    setAttempted(true);
    if (Object.keys(errors).length) return;
    const data = {
      machineId: v.machineId,
      date: v.date,
      kind: v.kind,
      description: v.description.trim(),
      downtimeHours: v.downtimeHours,
      partsCost: v.partsCost,
      labourCost: v.labourCost,
      performedBy: v.performedBy.trim(),
      status: (v.scheduled ? "SCHEDULED" : "COMPLETED") as MachineMaintenance["status"],
    };
    if (record) actions.updateMaintenance(record.id, { ...data, status: "COMPLETED" });
    else actions.addMaintenance(data);
    if (v.setMachineStatus) actions.updateMachine(v.machineId, { status: v.scheduled ? "UNDER_MAINTENANCE" : "ACTIVE" });
    toast.success(completing ? "Maintenance completed (demo)" : v.scheduled ? "Service scheduled (demo)" : "Maintenance logged (demo)", {
      description: "Saved in this browser session only. To account for the cost, record it as a Machine Maintenance expense.",
    });
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setV(init());
          setAttempted(false);
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{completing ? `Complete ${record.number}` : "Log maintenance"}</DialogTitle>
          <DialogDescription>{completing ? "Enter what was actually done, the downtime and the cost." : "Record a service or breakdown, or schedule an upcoming service."}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Machine" htmlFor="mt-machine" required error={attempted ? errors.machineId : undefined}>
            <Select value={v.machineId} onValueChange={(x) => set("machineId", x)} disabled={!!fixedMachineId || completing}>
              <SelectTrigger id="mt-machine" className="w-full"><SelectValue placeholder="Choose machine" /></SelectTrigger>
              <SelectContent>
                {state.machines.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Type" htmlFor="mt-kind">
            <RadioGroup id="mt-kind" value={v.kind} onValueChange={(x) => set("kind", x as MachineMaintenance["kind"])} className="flex h-9 items-center gap-4">
              <label className="flex items-center gap-1.5 text-sm"><RadioGroupItem value="PREVENTIVE" /> Preventive</label>
              <label className="flex items-center gap-1.5 text-sm"><RadioGroupItem value="BREAKDOWN" /> Breakdown</label>
            </RadioGroup>
          </Field>
          {!completing && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Switch checked={v.scheduled} onCheckedChange={(c) => { set("scheduled", c); set("date", c ? addDays(DEMO_TODAY, 7) : DEMO_TODAY); }} />
              Schedule for a future date (not done yet)
            </label>
          )}
          <Field label={v.scheduled ? "Scheduled date" : "Date done"} htmlFor="mt-date" error={attempted ? errors.date : undefined}>
            <Input id="mt-date" type="date" value={v.date} min={v.scheduled ? addDays(DEMO_TODAY, 1) : undefined} max={v.scheduled ? undefined : DEMO_TODAY} onChange={(e) => set("date", e.target.value)} />
          </Field>
          <Field label="Performed by" htmlFor="mt-by" required error={attempted ? errors.performedBy : undefined}>
            <Input id="mt-by" value={v.performedBy} onChange={(e) => set("performedBy", e.target.value)} placeholder="e.g. in-house operator / outside mechanic" />
          </Field>
          <Field label="Work description" htmlFor="mt-desc" required error={attempted ? errors.description : undefined} className="sm:col-span-2">
            <Textarea id="mt-desc" rows={2} value={v.description} onChange={(e) => set("description", e.target.value)} placeholder="e.g. Hydraulic oil change and filter replacement" />
          </Field>
          <Field label={v.scheduled ? "Expected downtime (hours)" : "Downtime (hours)"} htmlFor="mt-down">
            <NumberInput id="mt-down" value={v.downtimeHours} onValueChange={(x) => set("downtimeHours", x)} />
          </Field>
          <div />
          <Field label="Parts cost (Rs)" htmlFor="mt-parts">
            <NumberInput id="mt-parts" value={v.partsCost} onValueChange={(x) => set("partsCost", x)} />
          </Field>
          <Field label="Labour cost (Rs)" htmlFor="mt-labour" hint={<>Total <Money value={v.partsCost + v.labourCost} decimals={0} /></>} error={attempted ? errors.cost : undefined}>
            <NumberInput id="mt-labour" value={v.labourCost} onValueChange={(x) => set("labourCost", x)} />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={v.setMachineStatus} onCheckedChange={(c) => set("setMachineStatus", c)} />
            {v.scheduled ? "Mark the machine as under maintenance now" : "Mark the machine as active (back in service)"}
          </label>
        </div>
        <InfoNote>This is the maintenance log. The cost is not posted to the accounts from here; pay it through <strong>Expenses → Add Expense</strong> (category Machine Maintenance) so cash and profit stay correct.</InfoNote>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit}>{completing ? "Mark completed (demo)" : v.scheduled ? "Schedule (demo)" : "Save log (demo)"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
