import type { MachineJob, PricingModel } from "@/types/domain";
import { round2 } from "./money";

export const PRICING_MODEL_LABELS: Record<PricingModel, string> = {
  PER_HOUR: "Per hour",
  PER_DAY: "Per day",
  PER_PIECE: "Per piece",
  PER_KG: "Per kg",
  PER_TON: "Per ton",
  FIXED: "Fixed per job",
};

/** What the quantity means for each pricing model (shown next to the input). */
export const PRICING_QUANTITY_LABEL: Record<PricingModel, string> = {
  PER_HOUR: "Hours",
  PER_DAY: "Days",
  PER_PIECE: "Pieces",
  PER_KG: "Kg",
  PER_TON: "Tons",
  FIXED: "—",
};

/** Billable quantity for a job under its pricing model. */
export function billableQuantity(job: Pick<MachineJob, "pricingModel" | "quantity" | "hours">): number {
  switch (job.pricingModel) {
    case "PER_HOUR":
      return job.hours;
    case "FIXED":
      return 1;
    default:
      return job.quantity;
  }
}

/** Service charge for a job: rate × billable quantity (fixed jobs: the rate). */
export function jobCharge(job: Pick<MachineJob, "pricingModel" | "quantity" | "hours" | "rate">): number {
  return round2(job.rate * billableQuantity(job));
}

/** Utilization % = hours used ÷ hours available. */
export function utilizationPct(hoursUsed: number, workingDays: number, hoursPerDay: number): number {
  const available = workingDays * hoursPerDay;
  return available > 0 ? round2(Math.min((hoursUsed / available) * 100, 100)) : 0;
}
