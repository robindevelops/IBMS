import type { Derived } from "@/lib/data/store";
import type { DataState } from "@/lib/data/state";
import { type DateRange, isWithin } from "@/lib/domain/dates";
import { balanceOf } from "@/lib/domain/journal";
import { jobCharge, utilizationPct, workingDays } from "@/lib/domain/machines";
import { round2, sum } from "@/lib/domain/money";
import type { Machine } from "@/types/domain";

/** GL income account for a machine (4201, 4202, 4203 — by position, as the journal posts it). */
export function machineIncomeAccount(state: DataState, machineId: string): string {
  const idx = state.machines.findIndex((m) => m.id === machineId);
  return idx >= 0 ? `42${String(idx + 1).padStart(2, "0")}` : "4200";
}

export interface MachineStats {
  machine: Machine;
  /** Service income posted to the ledger in the period (after cancellations) */
  revenue: number;
  jobCount: number;
  hours: number;
  workingDays: number;
  utilization: number;
  /** Expenses linked to this machine (maintenance, electricity, repairs) */
  expenses: number;
  contribution: number;
  downtimeHours: number;
  /** Completed jobs not yet invoiced (any date) */
  unbilled: number;
  unbilledCount: number;
  activeCount: number;
}

/**
 * Figures for one machine over a period. Revenue comes from the journal so it
 * matches the profit & loss; hours and jobs come from job records.
 */
export function machineStats(state: DataState, derived: Derived, machine: Machine, range: DateRange): MachineStats {
  const jobs = state.machineJobs.filter((j) => j.machineId === machine.id);
  const inRange = jobs.filter((j) => j.status !== "CANCELLED" && isWithin(j.startDate, range));
  const revenue = balanceOf(derived.journal, machineIncomeAccount(state, machine.id), range, false);
  const hours = round2(sum(inRange, (j) => j.hours));
  const lastDay = range.to;
  const firstDay = range.from < machine.acquiredOn ? machine.acquiredOn : range.from;
  // Data starts at go-live; don't count days before the first recorded job as idle.
  const firstJob = jobs.reduce<string | null>((min, j) => (!min || j.startDate < min ? j.startDate : min), null);
  const from = firstJob && firstDay < firstJob ? firstJob : firstDay;
  const days = workingDays(from, lastDay, state.settings.weeklyOffDay);
  const expenses = sum(
    state.expenses.filter((x) => x.machineId === machine.id && isWithin(x.date, range)),
    (x) => x.amount,
  );
  const unbilledJobs = jobs.filter((j) => j.status === "COMPLETED");
  return {
    machine,
    revenue,
    jobCount: inRange.length,
    hours,
    workingDays: days,
    utilization: utilizationPct(hours, days, machine.availableHoursPerDay),
    expenses: round2(expenses),
    contribution: round2(revenue - expenses),
    downtimeHours: sum(
      state.maintenance.filter((m) => m.machineId === machine.id && m.status === "COMPLETED" && isWithin(m.date, range)),
      (m) => m.downtimeHours,
    ),
    unbilled: round2(sum(unbilledJobs, jobCharge)),
    unbilledCount: unbilledJobs.length,
    activeCount: jobs.filter((j) => j.status === "NEW" || j.status === "IN_PROGRESS").length,
  };
}
