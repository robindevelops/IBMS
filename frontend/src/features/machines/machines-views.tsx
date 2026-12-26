"use client";

import Link from "next/link";
import { useMemo } from "react";
import { toast } from "sonner";
import { CalendarClock, Clock, Cog, Download, Gauge, Plus, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DonutChart, TrendChart } from "@/components/charts/charts";
import { DataTable, type Column, type FilterDef } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { DetailList, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { downloadCSV } from "@/lib/download";
import { DEMO_TODAY, addMonths, isWithin, monthKey, monthLabel, startOfMonth } from "@/lib/domain/dates";
import { formatDate, formatQty } from "@/lib/domain/format";
import { PRICING_MODEL_LABELS, jobCharge } from "@/lib/domain/machines";
import { round2, sum } from "@/lib/domain/money";
import { cn } from "@/lib/utils";
import type { Expense, Machine, MachineJob, MachineMaintenance } from "@/types/domain";
import { machineIncomeAccount, machineStats } from "./machine-stats";
import { MaintenanceDialog } from "./maintenance-dialog";

/** Monthly machine income from the journal, one series per machine. */
function useMonthlyMachineRevenue(months = 6) {
  const { state, derived } = useData();
  return useMemo(() => {
    const keys = Array.from({ length: months }, (_, i) => monthKey(addMonths(DEMO_TODAY, i - (months - 1))));
    const from = startOfMonth(addMonths(DEMO_TODAY, -(months - 1)));
    const codes = new Map(state.machines.map((m) => [machineIncomeAccount(state, m.id), m.id]));
    const rows = new Map(keys.map((k) => [k, Object.fromEntries(state.machines.map((m) => [m.id, 0])) as Record<string, number>]));
    for (const e of derived.journal) {
      if (e.date < from) continue;
      const row = rows.get(monthKey(e.date));
      if (!row) continue;
      for (const l of e.lines) {
        const mid = codes.get(l.accountCode);
        if (mid) row[mid] += l.credit - l.debit;
      }
    }
    return keys.map((k) => ({ month: monthLabel(k), ...Object.fromEntries(Object.entries(rows.get(k)!).map(([id, v]) => [id, round2(v)])) }));
  }, [state, derived.journal, months]);
}

function UtilizationBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <Progress value={value} className="h-1.5" aria-label={`Utilization ${value.toFixed(0)}%`} />
      <span className="num w-10 text-end text-xs">{value.toFixed(0)}%</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Overview                                                           */
/* ------------------------------------------------------------------ */

export function MachinesOverviewView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const stats = useMemo(() => state.machines.map((m) => machineStats(state, derived, m, filter.range)), [state, derived, filter.range]);
  const monthly = useMonthlyMachineRevenue();
  const active = state.machineJobs.filter((j) => j.status === "IN_PROGRESS");
  const upcoming = state.maintenance.filter((m) => m.status === "SCHEDULED").sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      <PageHeader
        title="Press Machines"
        description="Three presses: jobs, utilization, maintenance and service income."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <MaintenanceDialog trigger={<Button variant="outline"><Wrench /> Log maintenance</Button>} />
            <Button asChild>
              <Link href="/machines/jobs/new"><Plus /> New job</Link>
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Service income" icon={Cog} emphasis="success" value={<Money value={sum(stats, (s) => s.revenue)} decimals={0} />} hint="All presses, posted invoices" href="/machines/revenue" />
        <StatCard label="Jobs running" icon={Clock} value={active.length} hint={`${state.machineJobs.filter((j) => j.status === "NEW").length} waiting to start`} href="/machines/jobs/active" />
        <StatCard label="Completed, not invoiced" icon={CalendarClock} emphasis={sum(stats, (s) => s.unbilledCount) ? "warning" : undefined} value={<Money value={sum(stats, (s) => s.unbilled)} decimals={0} />} hint={`${sum(stats, (s) => s.unbilledCount)} jobs to bill`} href="/machines/jobs/completed" />
        <StatCard label="Machine expenses" icon={Wrench} value={<Money value={sum(stats, (s) => s.expenses)} decimals={0} />} hint="Maintenance, repairs, power linked to a press" href="/expenses/all" />
      </div>

      <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {stats.map((s) => (
          <Link key={s.machine.id} href={`/machines/${s.machine.id}`} className="group rounded-lg border bg-card p-4 shadow-xs transition-colors hover:border-primary/50">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="num text-xs text-muted-foreground">{s.machine.code}</div>
                <div className="font-semibold group-hover:text-primary">{s.machine.name}</div>
                <div className="text-xs text-muted-foreground">{s.machine.type} · {s.machine.capacity}</div>
              </div>
              <StatusBadge status={s.machine.status} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">Income</dt><dd><Money value={s.revenue} decimals={0} className="font-semibold" /></dd></div>
              <div><dt className="text-xs text-muted-foreground">Contribution</dt><dd><Money value={s.contribution} decimals={0} colorize className="font-semibold" /></dd></div>
              <div><dt className="text-xs text-muted-foreground">Jobs</dt><dd className="num">{s.jobCount} <span className="text-xs text-muted-foreground">({s.activeCount} open)</span></dd></div>
              <div><dt className="text-xs text-muted-foreground">Hours used</dt><dd className="num">{formatQty(s.hours, 1)} <span className="text-xs text-muted-foreground">of {s.workingDays * s.machine.availableHoursPerDay}</span></dd></div>
            </dl>
            <div className="mt-3">
              <div className="mb-1 text-xs text-muted-foreground">Utilization</div>
              <UtilizationBar value={s.utilization} />
            </div>
            <div className="mt-3 border-t pt-2 text-xs text-muted-foreground">{PRICING_MODEL_LABELS[s.machine.defaultPricingModel]} · <Money value={s.machine.defaultRate} decimals={0} /></div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Service income by machine" description="Last 6 months, from posted service invoices" className="lg:col-span-2">
          <TrendChart data={monthly} xKey="month" stacked series={state.machines.map((m, i) => ({ key: m.id, label: m.code, color: `var(--chart-${i + 1})` }))} />
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Running now" contentClassName="p-0" action={<Link href="/machines/jobs/active" className="text-xs text-primary hover:underline">All active</Link>}>
            {active.length ? (
              <ul className="divide-y">
                {active.slice(0, 5).map((j) => (
                  <li key={j.id}>
                    <Link href={`/machines/jobs/${j.id}`} className="block px-4 py-2 text-sm hover:bg-muted/50">
                      <div className="flex justify-between gap-2"><span className="num font-medium">{j.number}</span><span className="text-xs text-muted-foreground">{derived.machineById.get(j.machineId)?.code}</span></div>
                      <div className="truncate text-xs text-muted-foreground">{derived.customerById.get(j.customerId)?.businessName} · {j.description}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">No jobs running.</p>
            )}
          </SectionCard>
          <SectionCard title="Upcoming maintenance" contentClassName="p-0" action={<Link href="/machines/maintenance" className="text-xs text-primary hover:underline">Log</Link>}>
            {upcoming.length ? (
              <ul className="divide-y">
                {upcoming.map((m) => (
                  <li key={m.id} className="px-4 py-2 text-sm">
                    <div className="flex justify-between gap-2"><span>{derived.machineById.get(m.machineId)?.code}</span><span className={cn("text-xs", m.date < DEMO_TODAY ? "font-medium text-destructive" : "text-muted-foreground")}>{formatDate(m.date)}{m.date < DEMO_TODAY ? " · overdue" : ""}</span></div>
                    <div className="truncate text-xs text-muted-foreground">{m.description}</div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing scheduled.</p>
            )}
          </SectionCard>
        </div>
      </div>
      <InfoNote className="mt-4">Utilization = machine hours used ÷ hours available ({state.settings.weeklyOffDay === 0 ? "Sunday" : "weekly off day"} closed; hours per day set on each machine). Days before the first recorded job are not counted.</InfoNote>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Machine profile                                                    */
/* ------------------------------------------------------------------ */

function jobColumns(derived: ReturnType<typeof useData>["derived"]): Column<MachineJob>[] {
  return [
    { id: "number", header: "Job #", cell: (j) => <span className="num font-medium">{j.number}{j.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (j) => j.number },
    { id: "date", header: "Start", cell: (j) => formatDate(j.startDate), sortValue: (j) => j.startDate },
    { id: "customer", header: "Customer", cell: (j) => <span className="line-clamp-1">{derived.customerById.get(j.customerId)?.businessName}</span>, sortValue: (j) => derived.customerById.get(j.customerId)?.businessName ?? "" },
    { id: "work", header: "Work", cell: (j) => <span className="line-clamp-1 text-muted-foreground">{j.description}</span>, exportValue: (j) => j.description, hideBelow: "md" },
    { id: "hours", header: "Hours", cell: (j) => formatQty(j.hours, 1), sortValue: (j) => j.hours, align: "right", hideBelow: "sm" },
    { id: "status", header: "Status", cell: (j) => <StatusBadge status={j.status} />, sortValue: (j) => j.status },
    { id: "amount", header: "Charge", cell: (j) => <Money value={j.status === "CANCELLED" ? 0 : jobCharge(j)} hideZero />, sortValue: (j) => (j.status === "CANCELLED" ? 0 : jobCharge(j)), align: "right" },
  ];
}

function maintenanceColumns(derived: ReturnType<typeof useData>["derived"], showMachine: boolean): Column<MachineMaintenance>[] {
  return [
    { id: "number", header: "Ref", cell: (m) => <span className="num font-medium">{m.number}{m.createdInSession && <DemoBadge className="ms-2" />}</span>, sortValue: (m) => m.number },
    { id: "date", header: "Date", cell: (m) => <span className={cn(m.status === "SCHEDULED" && m.date < DEMO_TODAY && "font-medium text-destructive")}>{formatDate(m.date)}</span>, sortValue: (m) => m.date },
    ...(showMachine ? [{ id: "machine", header: "Machine", cell: (m: MachineMaintenance) => derived.machineById.get(m.machineId)?.code ?? "—", sortValue: (m: MachineMaintenance) => derived.machineById.get(m.machineId)?.code ?? "" }] : []),
    { id: "kind", header: "Type", cell: (m) => <StatusBadge status={m.kind} />, sortValue: (m) => m.kind },
    { id: "description", header: "Work", cell: (m) => <div className="min-w-0"><div className="line-clamp-1">{m.description}</div><div className="text-xs text-muted-foreground">{m.performedBy}</div></div>, exportValue: (m) => m.description },
    { id: "downtime", header: "Downtime", cell: (m) => `${formatQty(m.downtimeHours, 0)} h`, sortValue: (m) => m.downtimeHours, align: "right", hideBelow: "md" },
    { id: "cost", header: "Logged cost", cell: (m) => <Money value={m.partsCost + m.labourCost} decimals={0} hideZero />, sortValue: (m) => m.partsCost + m.labourCost, align: "right", hideBelow: "sm" },
    { id: "status", header: "Status", cell: (m) => <StatusBadge status={m.status} />, sortValue: (m) => m.status },
    { id: "action", header: "", cell: (m) => (m.status === "SCHEDULED" ? <MaintenanceDialog record={m} trigger={<Button size="sm" variant="outline" className="h-7">Complete</Button>} /> : null), align: "right" },
  ];
}

export function MachineDetailView({ id }: { id: string }) {
  const { state, derived, actions } = useData();
  const [filter, setFilter] = useDateFilter("this_month");
  const machine = derived.machineById.get(id);
  const stats = useMemo(() => (machine ? machineStats(state, derived, machine, filter.range) : null), [state, derived, machine, filter.range]);
  const monthly = useMonthlyMachineRevenue();
  if (!machine || !stats) return <RecordNotFound entity="Machine" backHref="/machines" backLabel="Back to machines" />;
  const jobs = state.machineJobs.filter((j) => j.machineId === id);
  const logs = state.maintenance.filter((m) => m.machineId === id);
  const expenses = state.expenses.filter((x) => x.machineId === id);
  const topCustomers = (() => {
    const m = new Map<string, number>();
    for (const j of jobs) if (j.status === "INVOICED" && isWithin(j.completedDate ?? j.startDate, filter.range)) m.set(j.customerId, (m.get(j.customerId) ?? 0) + jobCharge(j));
    return [...m].map(([cid, value]) => ({ name: derived.customerById.get(cid)?.businessName ?? cid, value: round2(value) })).sort((a, b) => b.value - a.value).slice(0, 6);
  })();
  const expenseColumns: Column<Expense>[] = [
    { id: "number", header: "Expense #", cell: (x) => <Link href={`/expenses/all/${x.id}`} className="num text-primary hover:underline">{x.number}</Link>, sortValue: (x) => x.number, exportValue: (x) => x.number },
    { id: "date", header: "Date", cell: (x) => formatDate(x.date), sortValue: (x) => x.date },
    { id: "category", header: "Category", cell: (x) => derived.expenseCategoryById.get(x.categoryId)?.name ?? "—" },
    { id: "description", header: "Description", cell: (x) => <span className="line-clamp-1">{x.description}</span>, exportValue: (x) => x.description, hideBelow: "md" },
    { id: "amount", header: "Amount", cell: (x) => <Money value={x.amount} />, sortValue: (x) => x.amount, align: "right" },
  ];
  const jobFilters: FilterDef<MachineJob>[] = [{ id: "status", label: "Status", options: ["NEW", "IN_PROGRESS", "COMPLETED", "INVOICED", "CANCELLED"].map((s) => ({ value: s, label: s.replace("_", " ").toLowerCase() })), predicate: (j, v) => j.status === v }];

  return (
    <>
      <PageHeader
        title={machine.name}
        breadcrumbs={[{ label: "Press Machines", href: "/machines" }, { label: machine.code }]}
        meta={<StatusBadge status={machine.status} />}
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Select
              value={machine.status}
              onValueChange={(v) => {
                actions.updateMachine(machine.id, { status: v as Machine["status"] });
                toast.success("Machine status updated (demo)", { description: "Saved in this browser session only." });
              }}
            >
              <SelectTrigger className="w-full sm:w-[190px]" aria-label="Machine status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="IDLE">Idle</SelectItem>
                <SelectItem value="UNDER_MAINTENANCE">Under maintenance</SelectItem>
              </SelectContent>
            </Select>
            <MaintenanceDialog machineId={machine.id} trigger={<Button variant="outline"><Wrench /> Log maintenance</Button>} />
            <Button asChild>
              <Link href={`/machines/jobs/new?machine=${machine.id}`}><Plus /> New job</Link>
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Service income" emphasis="success" value={<Money value={stats.revenue} decimals={0} />} hint={`GL ${machineIncomeAccount(state, machine.id)}`} />
        <StatCard label="Linked expenses" value={<Money value={stats.expenses} decimals={0} />} />
        <StatCard label="Contribution" emphasis="primary" value={<Money value={stats.contribution} decimals={0} colorize />} hint="Income − linked expenses (before operator salary)" />
        <StatCard label="Utilization" icon={Gauge} value={`${stats.utilization.toFixed(0)}%`} hint={`${formatQty(stats.hours, 1)} of ${stats.workingDays * machine.availableHoursPerDay} h available`} />
        <StatCard label="Downtime" value={`${stats.downtimeHours} h`} hint="Completed maintenance in period" />
      </div>
      <Tabs defaultValue="overview">
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="jobs">Jobs ({jobs.length})</TabsTrigger>
          <TabsTrigger value="maintenance">Maintenance ({logs.length})</TabsTrigger>
          <TabsTrigger value="expenses">Expenses ({expenses.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-3">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <SectionCard title="Machine profile">
              <DetailList
                columns={1}
                items={[
                  { label: "Code", value: machine.code },
                  { label: "Type / capacity", value: `${machine.type} · ${machine.capacity}` },
                  { label: "Location", value: machine.location },
                  { label: "In service since", value: formatDate(machine.acquiredOn) },
                  { label: "Standard pricing", value: <>{PRICING_MODEL_LABELS[machine.defaultPricingModel]} · <Money value={machine.defaultRate} decimals={0} /></> },
                  { label: "Available hours / day", value: `${machine.availableHoursPerDay} h` },
                  { label: "Notes", value: machine.notes },
                ]}
              />
            </SectionCard>
            <SectionCard title="Monthly service income" className="lg:col-span-2">
              <TrendChart data={monthly} xKey="month" series={[{ key: machine.id, label: machine.code, color: "var(--chart-1)" }]} height={240} />
            </SectionCard>
            <SectionCard title="Top customers" description="Invoiced jobs in the selected period" className="lg:col-span-3">
              {topCustomers.length ? <DonutChart data={topCustomers} /> : <p className="py-8 text-center text-sm text-muted-foreground">No invoiced jobs in this period.</p>}
            </SectionCard>
          </div>
        </TabsContent>
        <TabsContent value="jobs" className="mt-3">
          <DataTable data={jobs} columns={jobColumns(derived)} getRowId={(j) => j.id} rowHref={(j) => `/machines/jobs/${j.id}`} searchText={(j) => `${j.number} ${derived.customerById.get(j.customerId)?.businessName ?? ""} ${j.description}`} filters={jobFilters} defaultSort={{ id: "date", desc: true }} exportFileName={`${machine.code}-jobs`} />
        </TabsContent>
        <TabsContent value="maintenance" className="mt-3">
          <DataTable data={logs} columns={maintenanceColumns(derived, false)} getRowId={(m) => m.id} searchText={(m) => `${m.number} ${m.description} ${m.performedBy}`} defaultSort={{ id: "date", desc: true }} exportFileName={`${machine.code}-maintenance`} emptyTitle="No maintenance logged" />
        </TabsContent>
        <TabsContent value="expenses" className="mt-3">
          <DataTable data={expenses} columns={expenseColumns} getRowId={(x) => x.id} searchText={(x) => `${x.number} ${x.description}`} defaultSort={{ id: "date", desc: true }} exportFileName={`${machine.code}-expenses`} emptyTitle="No expenses linked to this machine" footer={(rows) => ({ amount: <Money value={sum(rows, (x) => x.amount)} className="font-semibold" /> })} />
        </TabsContent>
      </Tabs>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Maintenance log                                                    */
/* ------------------------------------------------------------------ */

export function MaintenanceView() {
  const { state, derived } = useData();
  const scheduled = state.maintenance.filter((m) => m.status === "SCHEDULED");
  const overdue = scheduled.filter((m) => m.date < DEMO_TODAY);
  const done = state.maintenance.filter((m) => m.status === "COMPLETED");
  const filters: FilterDef<MachineMaintenance>[] = [
    { id: "machine", label: "Machine", options: state.machines.map((m) => ({ value: m.id, label: m.name })), predicate: (m, v) => m.machineId === v },
    { id: "kind", label: "Type", options: [{ value: "PREVENTIVE", label: "Preventive" }, { value: "BREAKDOWN", label: "Breakdown" }], predicate: (m, v) => m.kind === v },
    { id: "status", label: "Status", options: [{ value: "SCHEDULED", label: "Scheduled" }, { value: "COMPLETED", label: "Completed" }], predicate: (m, v) => m.status === v },
  ];
  return (
    <>
      <PageHeader title="Maintenance" breadcrumbs={[{ label: "Press Machines", href: "/machines" }, { label: "Maintenance" }]} description="Service history and upcoming maintenance for all presses." actions={<MaintenanceDialog trigger={<Button><Wrench /> Log maintenance</Button>} />} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Scheduled" value={scheduled.length} hint={overdue.length ? `${overdue.length} overdue` : "None overdue"} emphasis={overdue.length ? "danger" : undefined} />
        <StatCard label="Breakdowns (all time)" emphasis="warning" value={done.filter((m) => m.kind === "BREAKDOWN").length} hint={`${sum(done.filter((m) => m.kind === "BREAKDOWN"), (m) => m.downtimeHours)} h downtime`} />
        <StatCard label="Preventive services" value={done.filter((m) => m.kind === "PREVENTIVE").length} />
        <StatCard label="Logged cost" value={<Money value={sum(done, (m) => m.partsCost + m.labourCost)} decimals={0} />} hint="Parts + labour (log only)" />
      </div>
      <DataTable data={state.maintenance} columns={maintenanceColumns(derived, true)} getRowId={(m) => m.id} searchText={(m) => `${m.number} ${m.description} ${m.performedBy}`} filters={filters} defaultSort={{ id: "date", desc: true }} exportFileName="maintenance" />
      <InfoNote className="mt-3">Logged costs are for maintenance history. The money actually paid is recorded under Expenses → Machine Maintenance, which is what the accounts and machine profitability use.</InfoNote>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Revenue report                                                     */
/* ------------------------------------------------------------------ */

export function MachineRevenueView() {
  const { state, derived } = useData();
  const [filter, setFilter] = useDateFilter("this_year");
  const stats = useMemo(() => state.machines.map((m) => machineStats(state, derived, m, filter.range)), [state, derived, filter.range]);
  const monthly = useMonthlyMachineRevenue(12);
  const total = sum(stats, (s) => s.revenue);

  const byCustomer = useMemo(() => {
    const m = new Map<string, { jobs: number; value: number }>();
    for (const j of state.machineJobs) {
      if (j.status !== "INVOICED" || !isWithin(j.completedDate ?? j.startDate, filter.range)) continue;
      const r = m.get(j.customerId) ?? { jobs: 0, value: 0 };
      r.jobs += 1;
      r.value += jobCharge(j);
      m.set(j.customerId, r);
    }
    return [...m].map(([cid, r]) => ({ id: cid, name: derived.customerById.get(cid)?.businessName ?? cid, jobs: r.jobs, value: round2(r.value) }));
  }, [state.machineJobs, filter.range, derived.customerById]);

  const exportCSV = () =>
    downloadCSV(`machine-revenue-${filter.range.from}-to-${filter.range.to}`, [
      ["Machine", "Service income", "Jobs", "Hours used", "Hours available", "Utilization %", "Linked expenses", "Contribution", "Downtime hours"],
      ...stats.map((s) => [s.machine.name, s.revenue, s.jobCount, s.hours, s.workingDays * s.machine.availableHoursPerDay, s.utilization, s.expenses, s.contribution, s.downtimeHours]),
      ["Total", total, sum(stats, (s) => s.jobCount), sum(stats, (s) => s.hours), "", "", sum(stats, (s) => s.expenses), sum(stats, (s) => s.contribution), sum(stats, (s) => s.downtimeHours)],
    ]);

  return (
    <>
      <PageHeader
        title="Machine Revenue"
        breadcrumbs={[{ label: "Press Machines", href: "/machines" }, { label: "Revenue Report" }]}
        description="Service income, utilization and contribution for each press. Income matches the profit & loss (accounts 4201–4203)."
        actions={
          <>
            <DateRangePicker value={filter} onChange={setFilter} />
            <Button variant="outline" onClick={exportCSV}><Download /> Export CSV</Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total service income" emphasis="success" value={<Money value={total} decimals={0} />} />
        <StatCard label="Linked expenses" value={<Money value={sum(stats, (s) => s.expenses)} decimals={0} />} />
        <StatCard label="Contribution" emphasis="primary" value={<Money value={sum(stats, (s) => s.contribution)} decimals={0} colorize />} hint="Before operator salaries and depreciation" />
        <StatCard label="Jobs" value={sum(stats, (s) => s.jobCount)} hint={`${formatQty(sum(stats, (s) => s.hours), 0)} machine hours`} />
      </div>
      <SectionCard title="Per machine" className="mb-4" contentClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                {["Machine", "Income", "Share", "Jobs", "Hours", "Utilization", "Expenses", "Contribution", "Downtime"].map((h, i) => <th key={h} className={cn("px-3 py-2 font-medium", i === 0 ? "ps-4 text-start" : i === 5 ? "w-[160px] text-start" : "text-end")}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.machine.id} className="border-b last:border-0">
                  <td className="px-3 py-2 ps-4"><Link href={`/machines/${s.machine.id}`} className="font-medium hover:text-primary hover:underline">{s.machine.name}</Link></td>
                  <td className="px-3 py-2 text-end"><Money value={s.revenue} decimals={0} /></td>
                  <td className="num px-3 py-2 text-end text-xs">{total ? ((s.revenue / total) * 100).toFixed(1) : "0.0"}%</td>
                  <td className="num px-3 py-2 text-end">{s.jobCount}</td>
                  <td className="num px-3 py-2 text-end">{formatQty(s.hours, 1)}</td>
                  <td className="px-3 py-2"><UtilizationBar value={s.utilization} /></td>
                  <td className="px-3 py-2 text-end"><Money value={s.expenses} decimals={0} hideZero /></td>
                  <td className="px-3 py-2 text-end"><Money value={s.contribution} decimals={0} colorize className="font-medium" /></td>
                  <td className="num px-3 py-2 text-end">{s.downtimeHours} h</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/30 font-semibold">
                <td className="px-3 py-2 ps-4">Total</td>
                <td className="px-3 py-2 text-end"><Money value={total} decimals={0} /></td>
                <td />
                <td className="num px-3 py-2 text-end">{sum(stats, (s) => s.jobCount)}</td>
                <td className="num px-3 py-2 text-end">{formatQty(sum(stats, (s) => s.hours), 1)}</td>
                <td />
                <td className="px-3 py-2 text-end"><Money value={sum(stats, (s) => s.expenses)} decimals={0} /></td>
                <td className="px-3 py-2 text-end"><Money value={sum(stats, (s) => s.contribution)} decimals={0} colorize /></td>
                <td className="num px-3 py-2 text-end">{sum(stats, (s) => s.downtimeHours)} h</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </SectionCard>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Monthly service income" description="Last 12 months" className="lg:col-span-2">
          <TrendChart data={monthly} xKey="month" stacked series={state.machines.map((m, i) => ({ key: m.id, label: m.code, color: `var(--chart-${i + 1})` }))} />
        </SectionCard>
        <SectionCard title="Income share">
          <DonutChart data={stats.map((s) => ({ name: s.machine.code, value: s.revenue }))} />
        </SectionCard>
      </div>
      <div className="mt-4">
        <DataTable
          data={byCustomer}
          columns={[
            { id: "name", header: "Customer", cell: (r) => <Link href={`/customers/${r.id}`} className="hover:text-primary hover:underline">{r.name}</Link>, sortValue: (r) => r.name, exportValue: (r) => r.name },
            { id: "jobs", header: "Invoiced jobs", cell: (r) => r.jobs, sortValue: (r) => r.jobs, align: "right" },
            { id: "value", header: "Billed", cell: (r) => <Money value={r.value} decimals={0} className="font-medium" />, sortValue: (r) => r.value, align: "right" },
          ]}
          getRowId={(r) => r.id}
          searchText={(r) => r.name}
          searchPlaceholder="Search customer…"
          defaultSort={{ id: "value", desc: true }}
          pageSize={10}
          exportFileName="machine-revenue-by-customer"
          emptyTitle="No invoiced jobs in this period"
        />
      </div>
    </>
  );
}
