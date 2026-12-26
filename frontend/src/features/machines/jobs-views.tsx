"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { CheckCircle2, CircleAlert, ExternalLink, FileText, Play, Plus, Printer, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CustomerSelector } from "@/components/business/customer-selector";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { Field } from "@/components/shared/form-field";
import { ConfirmationDialog, DetailList, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { NumberInput } from "@/components/shared/number-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { DEMO_TODAY, addDays, isWithin } from "@/lib/domain/dates";
import { formatDate, formatQty } from "@/lib/domain/format";
import { JOB_STATUS_LABELS, PRICING_MODEL_LABELS, PRICING_QUANTITY_LABEL, billableQuantity, jobCharge } from "@/lib/domain/machines";
import { sum } from "@/lib/domain/money";
import { cn } from "@/lib/utils";
import type { JobStatus, MachineJob, PricingModel } from "@/types/domain";

const PRICING_MODELS = Object.keys(PRICING_MODEL_LABELS) as PricingModel[];

/** "Qty × rate" summary for a job, e.g. "6 hours × Rs 3,500". */
function quantityText(j: Pick<MachineJob, "pricingModel" | "quantity" | "hours">): string {
  if (j.pricingModel === "FIXED") return "Fixed charge";
  return `${formatQty(billableQuantity(j))} ${PRICING_QUANTITY_LABEL[j.pricingModel].toLowerCase()}`;
}

/* ------------------------------------------------------------------ */
/* Job lists                                                          */
/* ------------------------------------------------------------------ */

type Scope = "all" | "active" | "completed";

export function JobsListView() {
  return <JobsList scope="all" />;
}
export function ActiveJobsView() {
  return <JobsList scope="active" />;
}
export function CompletedJobsView() {
  return <JobsList scope="completed" />;
}

function JobsList({ scope }: { scope: Scope }) {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter(scope === "active" ? "all" : "this_month");
  const rows = useMemo(
    () =>
      state.machineJobs.filter((j) => {
        if (scope === "active") return j.status === "NEW" || j.status === "IN_PROGRESS";
        if (scope === "completed") return (j.status === "COMPLETED" || j.status === "INVOICED") && isWithin(j.completedDate ?? j.startDate, filter.range);
        return isWithin(j.startDate, filter.range);
      }),
    [state.machineJobs, scope, filter.range],
  );
  const title = scope === "active" ? "Active Jobs" : scope === "completed" ? "Completed Jobs" : "Job Orders";
  const charge = (j: MachineJob) => (j.status === "CANCELLED" ? 0 : jobCharge(j));
  const unbilled = rows.filter((j) => j.status === "COMPLETED");

  const columns: Column<MachineJob>[] = [
    { id: "number", header: "Job #", cell: (j) => <span className="num font-medium">{j.number}{j.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (j) => j.number },
    { id: "date", header: scope === "completed" ? "Completed" : "Start", cell: (j) => formatDate(scope === "completed" ? j.completedDate : j.startDate), sortValue: (j) => (scope === "completed" ? (j.completedDate ?? "") : j.startDate) },
    { id: "machine", header: "Machine", cell: (j) => <span className="whitespace-nowrap">{derived.machineById.get(j.machineId)?.code}</span>, sortValue: (j) => derived.machineById.get(j.machineId)?.code ?? "", exportValue: (j) => derived.machineById.get(j.machineId)?.name ?? "" },
    { id: "customer", header: "Customer", cell: (j) => { const c = derived.customerById.get(j.customerId); return c ? <span className="line-clamp-1">{c.isWalkIn ? "Walk-in" : c.businessName}</span> : "—"; }, sortValue: (j) => derived.customerById.get(j.customerId)?.businessName ?? "" },
    { id: "work", header: "Work", cell: (j) => <span className="line-clamp-1 text-muted-foreground">{j.description}</span>, exportValue: (j) => j.description, hideBelow: "lg" },
    { id: "qty", header: "Billable", cell: (j) => <span className="text-xs">{quantityText(j)}</span>, exportValue: (j) => quantityText(j), hideBelow: "md" },
    { id: "operator", header: "Operator", cell: (j) => <span className="text-xs">{j.operatorId ? derived.employeeById.get(j.operatorId)?.name : "—"}</span>, exportValue: (j) => (j.operatorId ? (derived.employeeById.get(j.operatorId)?.name ?? "") : ""), hideBelow: "lg" },
    { id: "status", header: "Status", cell: (j) => <StatusBadge status={j.status} label={j.status === "COMPLETED" ? "Not invoiced" : undefined} tone={j.status === "COMPLETED" ? "warning" : undefined} />, sortValue: (j) => j.status, exportValue: (j) => JOB_STATUS_LABELS[j.status] },
    { id: "amount", header: "Charge", cell: (j) => <Money value={charge(j)} hideZero className="font-medium" />, sortValue: charge, align: "right" },
  ];
  const filters: FilterDef<MachineJob>[] = [
    { id: "machine", label: "Machine", options: state.machines.map((m) => ({ value: m.id, label: m.name })), predicate: (j, v) => j.machineId === v },
    {
      id: "status",
      label: "Status",
      options: (Object.keys(JOB_STATUS_LABELS) as JobStatus[])
        .filter((s) => (scope === "active" ? s === "NEW" || s === "IN_PROGRESS" : scope === "completed" ? s === "COMPLETED" || s === "INVOICED" : true))
        .map((s) => ({ value: s, label: s === "COMPLETED" ? "Completed — not invoiced" : JOB_STATUS_LABELS[s] })),
      predicate: (j, v) => j.status === v,
    },
    { id: "operator", label: "Operator", options: state.employees.filter((e) => e.department === "MACHINES").map((e) => ({ value: e.id, label: e.name })), predicate: (j, v) => j.operatorId === v },
    { id: "material", label: "Material", options: [{ value: "CUSTOMER", label: "Customer's material" }, { value: "ITTEHAD", label: "Our material" }], predicate: (j, v) => j.materialOwner === v },
  ];

  return (
    <>
      <PageHeader
        title={title}
        breadcrumbs={[{ label: "Press Machines", href: "/machines" }, { label: title }]}
        description={scope === "active" ? "Jobs waiting to start or running now, on all three presses." : scope === "completed" ? "Finished jobs. Completed jobs that are not invoiced yet are money still to be billed." : "Every press machine job order."}
        actions={
          <>
            {scope !== "active" && <DateRangePicker value={filter} onChange={setFilter} />}
            <Button asChild>
              <Link href="/machines/jobs/new"><Plus /> New job</Link>
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Jobs" value={rows.length} hint={scope === "active" ? `${rows.filter((j) => j.status === "IN_PROGRESS").length} running · ${rows.filter((j) => j.status === "NEW").length} waiting` : `${formatDate(filter.range.from)} – ${formatDate(filter.range.to)}`} />
        <StatCard label={scope === "active" ? "Estimated value" : "Job value"} emphasis="primary" value={<Money value={sum(rows, charge)} decimals={0} />} />
        <StatCard label="Hours used" value={formatQty(sum(rows.filter((j) => j.status !== "CANCELLED"), (j) => j.hours), 1)} />
        <StatCard label="To be invoiced" emphasis={unbilled.length ? "warning" : undefined} value={<Money value={sum(unbilled, jobCharge)} decimals={0} />} hint={`${unbilled.length} completed jobs not billed`} />
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(j) => j.id}
        rowHref={(j) => `/machines/jobs/${j.id}`}
        searchText={(j) => `${j.number} ${derived.customerById.get(j.customerId)?.businessName ?? ""} ${j.description} ${j.materialDetails}`}
        searchPlaceholder="Search job #, customer, work or material…"
        filters={filters}
        defaultSort={{ id: "date", desc: true }}
        pageSize={20}
        exportFileName={`machine-jobs-${scope}`}
        emptyTitle={scope === "active" ? "No active jobs" : "No jobs in this period"}
        emptyAction={<Button asChild size="sm"><Link href="/machines/jobs/new"><Plus /> New job</Link></Button>}
        footer={(visible) => ({ number: <span className="text-xs">{visible.length} shown</span>, amount: <Money value={sum(visible, charge)} className="font-semibold" /> })}
      />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Job detail                                                         */
/* ------------------------------------------------------------------ */

function CompleteJobDialog({ job }: { job: MachineJob }) {
  const { actions } = useData();
  const [open, setOpen] = useState(false);
  const [hours, setHours] = useState(job.hours || (job.pricingModel === "PER_HOUR" ? job.quantity : 0));
  const [quantity, setQuantity] = useState(job.quantity);
  const [date, setDate] = useState(DEMO_TODAY);
  const [attempted, setAttempted] = useState(false);
  const draft = { ...job, hours, quantity: job.pricingModel === "PER_HOUR" ? hours : quantity };
  const errors: string[] = [];
  if (hours <= 0) errors.push("Enter the machine hours actually used (needed for utilization).");
  if (job.pricingModel !== "PER_HOUR" && job.pricingModel !== "FIXED" && quantity <= 0) errors.push(`Enter the ${PRICING_QUANTITY_LABEL[job.pricingModel].toLowerCase()} to bill.`);
  if (date < job.startDate) errors.push("Completion date can't be before the start date.");
  if (date > DEMO_TODAY) errors.push("Completion date can't be in the future.");

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setAttempted(false); }}>
      <DialogTrigger asChild>
        <Button><CheckCircle2 /> Complete job</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Complete {job.number}</DialogTitle>
          <DialogDescription>Enter the actual work done. The charge is calculated from it.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Machine hours used" htmlFor="cj-hours" required>
            <NumberInput id="cj-hours" value={hours} onValueChange={setHours} decimals={1} />
          </Field>
          {job.pricingModel !== "PER_HOUR" && job.pricingModel !== "FIXED" && (
            <Field label={`Billable ${PRICING_QUANTITY_LABEL[job.pricingModel].toLowerCase()}`} htmlFor="cj-qty" required>
              <NumberInput id="cj-qty" value={quantity} onValueChange={setQuantity} decimals={2} />
            </Field>
          )}
          <Field label="Completed on" htmlFor="cj-date">
            <Input id="cj-date" type="date" value={date} min={job.startDate} max={DEMO_TODAY} onChange={(e) => setDate(e.target.value || DEMO_TODAY)} />
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-md bg-muted/60 px-3 py-2 text-sm">
          <span className="text-muted-foreground">{quantityText(draft)} × <Money value={job.rate} decimals={0} /></span>
          <Money value={jobCharge(draft)} className="font-semibold" />
        </div>
        {attempted && errors.length > 0 && <ul role="alert" className="list-disc rounded-md border border-destructive/30 bg-destructive/5 py-2 ps-7 pe-3 text-xs text-destructive">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            onClick={() => {
              setAttempted(true);
              if (errors.length) return;
              actions.updateMachineJob(job.id, { status: "COMPLETED", hours, quantity: draft.quantity, completedDate: date });
              toast.success("Job completed (demo)", { description: "Saved in this browser session only. Create the invoice to bill the customer." });
              setOpen(false);
            }}
          >
            Mark completed
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function JobDetailView({ id }: { id: string }) {
  const router = useRouter();
  const { state, derived, actions } = useData();
  const job = state.machineJobs.find((j) => j.id === id);
  if (!job) return <RecordNotFound entity="Job" backHref="/machines/jobs" backLabel="Back to jobs" />;
  const machine = derived.machineById.get(job.machineId);
  const customer = derived.customerById.get(job.customerId);
  const operator = job.operatorId ? derived.employeeById.get(job.operatorId) : undefined;
  const invoice = job.invoiceId ? state.salesInvoices.find((i) => i.id === job.invoiceId) : undefined;
  const charge = jobCharge(job);
  const steps: Array<{ key: JobStatus; label: string; date?: string | null }> = [
    { key: "NEW", label: "Created", date: job.startDate },
    { key: "IN_PROGRESS", label: "In progress" },
    { key: "COMPLETED", label: "Completed", date: job.completedDate },
    { key: "INVOICED", label: "Invoiced", date: invoice?.date },
  ];
  const order: JobStatus[] = ["NEW", "IN_PROGRESS", "COMPLETED", "INVOICED"];
  const reached = order.indexOf(job.status);

  return (
    <>
      <PageHeader
        title={<span className="num">{job.number}</span>}
        breadcrumbs={[{ label: "Press Machines", href: "/machines" }, { label: "Job Orders", href: "/machines/jobs" }, { label: job.number }]}
        meta={
          <>
            <StatusBadge status={job.status} label={job.status === "COMPLETED" ? "Completed — not invoiced" : undefined} tone={job.status === "COMPLETED" ? "warning" : undefined} />
            {job.createdInSession ? <DemoBadge /> : <StatusBadge tone="neutral" label="Sample data" />}
          </>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => window.print()}><Printer /> Print job card</Button>
            {(job.status === "NEW" || job.status === "IN_PROGRESS") && (
              <ConfirmationDialog
                trigger={<Button variant="outline"><XCircle /> Cancel job</Button>}
                title={`Cancel ${job.number}?`}
                description="The job stays on record as cancelled, with your reason. Nothing is billed."
                confirmLabel="Cancel job"
                destructive
                requireReason
                onConfirm={(reason) => {
                  actions.updateMachineJob(job.id, { status: "CANCELLED", cancelReason: reason });
                  toast.success("Job cancelled (demo)", { description: "Saved in this browser session only." });
                }}
              />
            )}
            {job.status === "NEW" && (
              <Button
                onClick={() => {
                  actions.updateMachineJob(job.id, { status: "IN_PROGRESS", startDate: job.startDate > DEMO_TODAY ? DEMO_TODAY : job.startDate });
                  toast.success("Job started (demo)", { description: "Saved in this browser session only." });
                }}
              >
                <Play /> Start job
              </Button>
            )}
            {job.status === "IN_PROGRESS" && <CompleteJobDialog job={job} />}
            {job.status === "COMPLETED" && (
              <ConfirmationDialog
                trigger={<Button><FileText /> Create invoice</Button>}
                title="Create service invoice?"
                description={<>A posted sales invoice of <Money value={charge} className="font-medium" /> will be added to {customer?.businessName}&apos;s khata, dated {formatDate(DEMO_TODAY)}. This is demo data and is kept only in this browser session.</>}
                confirmLabel="Create invoice"
                onConfirm={() => {
                  const invId = actions.invoiceMachineJob(job.id, DEMO_TODAY);
                  if (!invId) {
                    toast.error("Could not create the invoice", { description: "The machine's service item or the customer is missing." });
                    return;
                  }
                  toast.success("Service invoice created (demo)", { description: "Saved in this browser session only." });
                  router.push(`/sales/invoices/${invId}`);
                }}
              />
            )}
            {invoice && (
              <Button variant="outline" asChild>
                <Link href={`/sales/invoices/${invoice.id}`}><ExternalLink /> {invoice.number}</Link>
              </Button>
            )}
          </>
        }
      />

      {job.status !== "CANCELLED" ? (
        <ol className="no-print mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Job progress">
          {steps.map((s, i) => (
            <li key={s.key} className={cn("rounded-md border px-3 py-2 text-xs", i <= reached ? "border-primary/40 bg-primary/5" : "text-muted-foreground")}>
              <div className="flex items-center gap-1.5 font-medium">{i <= reached ? <CheckCircle2 className="size-3.5 text-primary" /> : <span className="size-3.5 rounded-full border" />}{s.label}</div>
              {i <= reached && s.date && <div className="mt-0.5 text-muted-foreground">{formatDate(s.date)}</div>}
            </li>
          ))}
        </ol>
      ) : (
        <InfoNote tone="warning" className="mb-4">Cancelled{job.cancelReason ? `: ${job.cancelReason}` : "."}</InfoNote>
      )}
      {invoice?.status === "CANCELLED" && <InfoNote tone="warning" className="mb-4">The service invoice {invoice.number} was cancelled. The job is no longer billed.</InfoNote>}

      <div className="print-area grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Job card" className="lg:col-span-2">
          <DetailList
            items={[
              { label: "Machine", value: machine ? <Link href={`/machines/${machine.id}`} className="text-primary hover:underline">{machine.name}</Link> : "—" },
              { label: "Customer", value: customer ? <Link href={`/customers/${customer.id}`} className="text-primary hover:underline">{customer.isWalkIn ? "Walk-in Customer" : customer.businessName}</Link> : "—" },
              { label: "Work", value: job.description },
              { label: "Material", value: `${job.materialDetails} — ${job.materialOwner === "CUSTOMER" ? "customer's own material" : "Ittehad's material (bill separately on a sales invoice)"}` },
              { label: "Operator", value: operator?.name ?? "Not assigned" },
              { label: "Start date", value: formatDate(job.startDate) },
              { label: "Completed", value: formatDate(job.completedDate) },
              { label: "Machine hours used", value: job.hours ? `${formatQty(job.hours, 1)} h` : "—" },
              ...(job.notes ? [{ label: "Notes", value: job.notes }] : []),
            ]}
          />
        </SectionCard>
        <SectionCard title="Charge">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Pricing</dt><dd>{PRICING_MODEL_LABELS[job.pricingModel]}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Rate</dt><dd><Money value={job.rate} decimals={0} /></dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Billable</dt><dd>{quantityText(job)}</dd></div>
            <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>{job.status === "NEW" || job.status === "IN_PROGRESS" ? "Estimated" : "Total"}</dt><dd><Money value={job.status === "CANCELLED" ? 0 : charge} /></dd></div>
          </dl>
          {(job.status === "NEW" || job.status === "IN_PROGRESS") && <p className="mt-3 text-xs text-muted-foreground">Final charge is set when the job is completed with actual hours/quantity.</p>}
          {job.status === "COMPLETED" && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs"><CircleAlert className="mt-0.5 size-3.5 text-warning" />Work is done but not billed yet. Create the invoice so it reaches the customer&apos;s khata.</div>
          )}
        </SectionCard>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* New job                                                            */
/* ------------------------------------------------------------------ */

const jobSchema = z
  .object({
    machineId: z.string().min(1, "Choose a machine"),
    customerId: z.string().min(1, "Choose the customer"),
    description: z.string().trim().min(3, "Describe the work").max(120),
    materialOwner: z.enum(["CUSTOMER", "ITTEHAD"]),
    materialDetails: z.string().trim().min(2, "What material, e.g. MS 5 mm plates").max(80),
    pricingModel: z.enum(PRICING_MODELS as [PricingModel, ...PricingModel[]]),
    rate: z.number({ error: "Enter the rate" }).positive("Rate must be greater than zero"),
    quantity: z.number({ error: "Enter the quantity" }).min(0),
    startDate: z.string().min(1).refine((d) => d <= addDays(DEMO_TODAY, 60), "Start within the next 60 days"),
    operatorId: z.string(),
    startNow: z.boolean(),
    notes: z.string().trim().max(200),
  })
  .refine((v) => v.pricingModel === "FIXED" || v.quantity > 0, { path: ["quantity"], message: "Enter the expected quantity" })
  .refine((v) => !v.startNow || v.startDate <= DEMO_TODAY, { path: ["startDate"], message: "A job that starts now can't have a future start date" });

type JobForm = z.infer<typeof jobSchema>;

export function NewJobView({ initialMachineId }: { initialMachineId?: string }) {
  const router = useRouter();
  const { state, derived, actions } = useData();
  const first = state.machines.find((m) => m.id === initialMachineId) ?? state.machines.find((m) => m.status === "ACTIVE") ?? state.machines[0];
  const form = useForm<JobForm>({
    resolver: zodResolver(jobSchema),
    mode: "onTouched",
    defaultValues: { machineId: first?.id ?? "", customerId: "", description: "", materialOwner: "CUSTOMER", materialDetails: "", pricingModel: first?.defaultPricingModel ?? "PER_HOUR", rate: first?.defaultRate ?? 0, quantity: 0, startDate: DEMO_TODAY, operatorId: "", startNow: true, notes: "" },
  });
  const { control, register, handleSubmit, watch, setValue, formState } = form;
  const errors = formState.errors;
  const machineId = watch("machineId");
  const pricingModel = watch("pricingModel");
  const rate = watch("rate");
  const quantity = watch("quantity");
  const customerId = watch("customerId");
  const machine = derived.machineById.get(machineId);
  const customer = derived.customerById.get(customerId);
  const operators = state.employees.filter((e) => e.department === "MACHINES" && e.status === "ACTIVE");
  const estimate = jobCharge({ pricingModel, rate: Number.isFinite(rate) ? rate : 0, quantity: Number.isFinite(quantity) ? quantity : 0, hours: Number.isFinite(quantity) ? quantity : 0 });
  const busy = state.machineJobs.filter((j) => j.machineId === machineId && j.status === "IN_PROGRESS").length;

  const onSubmit = handleSubmit((v) => {
    const id = actions.addMachineJob({
      machineId: v.machineId,
      customerId: v.customerId,
      description: v.description.trim(),
      materialOwner: v.materialOwner,
      materialDetails: v.materialDetails.trim(),
      pricingModel: v.pricingModel,
      rate: v.rate,
      quantity: v.pricingModel === "FIXED" ? 1 : v.quantity,
      hours: 0,
      startDate: v.startDate,
      completedDate: null,
      status: v.startNow ? "IN_PROGRESS" : "NEW",
      operatorId: v.operatorId || null,
      invoiceId: null,
      notes: v.notes.trim() || undefined,
    });
    toast.success("Job created (demo)", { description: "Saved in this browser session only." });
    router.push(`/machines/jobs/${id}`);
  });

  return (
    <>
      <PageHeader title="New Machine Job" breadcrumbs={[{ label: "Press Machines", href: "/machines" }, { label: "Job Orders", href: "/machines/jobs" }, { label: "New" }]} description="Book press machine work for a customer. The charge is billed on a service invoice when the job is completed." />
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <SectionCard title="Machine">
            <Controller
              control={control}
              name="machineId"
              render={({ field }) => (
                <RadioGroup
                  value={field.value}
                  onValueChange={(id) => {
                    field.onChange(id);
                    const m = derived.machineById.get(id);
                    if (m) {
                      setValue("pricingModel", m.defaultPricingModel);
                      setValue("rate", m.defaultRate);
                    }
                  }}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                  aria-label="Machine"
                >
                  {state.machines.map((m) => (
                    <label key={m.id} className={cn("flex cursor-pointer flex-col gap-1 rounded-md border p-3 text-sm transition-colors hover:border-primary/50", field.value === m.id && "border-primary ring-2 ring-primary/20")}>
                      <span className="flex items-center gap-2 font-medium"><RadioGroupItem value={m.id} />{m.name}</span>
                      <span className="text-xs text-muted-foreground">{m.capacity} · {PRICING_MODEL_LABELS[m.defaultPricingModel]} <Money value={m.defaultRate} decimals={0} /></span>
                      <StatusBadge status={m.status} className="self-start" />
                    </label>
                  ))}
                </RadioGroup>
              )}
            />
            {machine?.status === "UNDER_MAINTENANCE" && <InfoNote tone="warning" className="mt-3">{machine.name} is under maintenance. Schedule the job for after it is back in service.</InfoNote>}
            {busy > 0 && <InfoNote className="mt-3">{busy} job{busy > 1 ? "s are" : " is"} already running on this machine.</InfoNote>}
          </SectionCard>
          <SectionCard title="Work">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Customer" htmlFor="job-customer" required error={errors.customerId?.message} className="sm:col-span-2">
                <Controller control={control} name="customerId" render={({ field }) => <CustomerSelector id="job-customer" value={field.value || null} onChange={field.onChange} />} />
              </Field>
              <Field label="Work description" htmlFor="job-desc" required error={errors.description?.message} className="sm:col-span-2">
                <Input id="job-desc" placeholder="e.g. Chassis long member forming" {...register("description")} />
              </Field>
              <Field label="Material belongs to" htmlFor="job-owner">
                <Controller
                  control={control}
                  name="materialOwner"
                  render={({ field }) => (
                    <RadioGroup id="job-owner" value={field.value} onValueChange={field.onChange} className="flex h-9 items-center gap-4">
                      <label className="flex items-center gap-1.5 text-sm"><RadioGroupItem value="CUSTOMER" /> Customer</label>
                      <label className="flex items-center gap-1.5 text-sm"><RadioGroupItem value="ITTEHAD" /> Ittehad (our stock)</label>
                    </RadioGroup>
                  )}
                />
              </Field>
              <Field label="Material details" htmlFor="job-mat" required error={errors.materialDetails?.message}>
                <Input id="job-mat" placeholder="e.g. MS 5 mm plates, 40 pcs" {...register("materialDetails")} />
              </Field>
              {watch("materialOwner") === "ITTEHAD" && <InfoNote className="sm:col-span-2">Material from our stock is sold on a normal sales invoice (so stock and cost are recorded). This job bills only the machine work.</InfoNote>}
              <Field label="Operator" htmlFor="job-op">
                <Controller
                  control={control}
                  name="operatorId"
                  render={({ field }) => (
                    <Select value={field.value || "none"} onValueChange={(x) => field.onChange(x === "none" ? "" : x)}>
                      <SelectTrigger id="job-op" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Assign later</SelectItem>
                        {operators.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field label="Start date" htmlFor="job-start" error={errors.startDate?.message}>
                <Input id="job-start" type="date" max={addDays(DEMO_TODAY, 60)} {...register("startDate")} />
              </Field>
              <Field label="Notes" htmlFor="job-notes" className="sm:col-span-2">
                <Textarea id="job-notes" rows={2} {...register("notes")} />
              </Field>
            </div>
          </SectionCard>
        </div>
        <div className="space-y-4">
          <SectionCard title="Pricing">
            <div className="space-y-3">
              <Field label="Pricing model" htmlFor="job-pricing">
                <Controller
                  control={control}
                  name="pricingModel"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="job-pricing" className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PRICING_MODELS.map((p) => <SelectItem key={p} value={p}>{PRICING_MODEL_LABELS[p]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field label={pricingModel === "FIXED" ? "Job price (Rs)" : `Rate (Rs ${PRICING_MODEL_LABELS[pricingModel].toLowerCase()})`} htmlFor="job-rate" required error={errors.rate?.message} hint={machine && rate !== machine.defaultRate ? <>Standard rate: <Money value={machine.defaultRate} decimals={0} /></> : undefined}>
                <Controller control={control} name="rate" render={({ field }) => <NumberInput id="job-rate" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} />} />
              </Field>
              {pricingModel !== "FIXED" && (
                <Field label={`Expected ${PRICING_QUANTITY_LABEL[pricingModel].toLowerCase()}`} htmlFor="job-qty" required error={errors.quantity?.message} hint="An estimate; the actual figure is entered at completion.">
                  <Controller control={control} name="quantity" render={({ field }) => <NumberInput id="job-qty" value={field.value} onValueChange={field.onChange} onBlur={field.onBlur} decimals={2} />} />
                </Field>
              )}
              <div className="flex justify-between border-t pt-3 text-base font-semibold">
                <span>Estimated charge</span>
                <Money value={estimate} />
              </div>
              {customer && !customer.isWalkIn && <p className="text-xs text-muted-foreground">{customer.businessName} current balance: <Money value={derived.receivables.byCustomer.get(customer.id)?.balance ?? 0} decimals={0} /></p>}
              <Controller
                control={control}
                name="startNow"
                render={({ field }) => (
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
                    Work starts now (status: In progress)
                  </label>
                )}
              />
              {errors.startNow && <p className="text-xs text-destructive">{errors.startNow.message}</p>}
              <Button type="submit" className="w-full" disabled={formState.isSubmitting}>Create job (demo)</Button>
              <Button type="button" variant="outline" className="w-full" asChild>
                <Link href="/machines/jobs">Cancel</Link>
              </Button>
            </div>
          </SectionCard>
        </div>
      </form>
    </>
  );
}
