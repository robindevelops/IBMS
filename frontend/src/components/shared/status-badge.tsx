import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral" | "primary";

const TONE_CLASSES: Record<Tone, string> = {
  success: "bg-success/[0.08] text-[oklch(0.45_0.12_154)] ring-success/20",
  warning: "bg-warning/[0.12] text-[oklch(0.5_0.12_60)] ring-warning/30",
  danger: "bg-destructive/[0.07] text-destructive ring-destructive/20",
  info: "bg-info/[0.08] text-[oklch(0.5_0.1_215)] ring-info/20",
  neutral: "bg-muted text-muted-foreground ring-border",
  primary: "bg-primary/[0.07] text-primary ring-primary/20",
};

const DOT_CLASSES: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  info: "bg-info",
  neutral: "bg-muted-foreground/60",
  primary: "bg-primary",
};

/** Known statuses across modules → tone + label. Unknown statuses fall back to neutral. */
const STATUS_MAP: Record<string, { tone: Tone; label: string }> = {
  DRAFT: { tone: "neutral", label: "Draft" },
  POSTED: { tone: "success", label: "Posted" },
  CANCELLED: { tone: "danger", label: "Cancelled" },
  PAID: { tone: "success", label: "Paid" },
  PARTIAL: { tone: "warning", label: "Partially paid" },
  UNPAID: { tone: "danger", label: "Unpaid" },
  ACTIVE: { tone: "success", label: "Active" },
  INACTIVE: { tone: "neutral", label: "Inactive" },
  ON_HOLD: { tone: "warning", label: "On hold" },
  ON_LEAVE: { tone: "warning", label: "On leave" },
  LEFT: { tone: "neutral", label: "Left" },
  NEW: { tone: "info", label: "New" },
  IN_PROGRESS: { tone: "primary", label: "In progress" },
  COMPLETED: { tone: "success", label: "Completed" },
  INVOICED: { tone: "neutral", label: "Invoiced" },
  UNDER_MAINTENANCE: { tone: "warning", label: "Under maintenance" },
  IDLE: { tone: "neutral", label: "Idle" },
  SCHEDULED: { tone: "info", label: "Scheduled" },
  PENDING_APPROVAL: { tone: "warning", label: "Pending approval" },
  REJECTED: { tone: "danger", label: "Rejected" },
  SENT: { tone: "info", label: "Sent" },
  PARTIALLY_RECEIVED: { tone: "warning", label: "Partially received" },
  RECEIVED: { tone: "success", label: "Received" },
  CLOSED: { tone: "neutral", label: "Closed" },
  OUT: { tone: "danger", label: "Out of stock" },
  LOW: { tone: "warning", label: "Low stock" },
  OK: { tone: "success", label: "In stock" },
  PREVENTIVE: { tone: "info", label: "Preventive" },
  BREAKDOWN: { tone: "danger", label: "Breakdown" },
  RECEIPT: { tone: "success", label: "Received" },
  DISBURSEMENT: { tone: "info", label: "Paid out" },
};

export function StatusBadge({ status, label, tone, className }: { status?: string; label?: string; tone?: Tone; className?: string }) {
  const mapped = status ? STATUS_MAP[status] : undefined;
  const t = tone ?? mapped?.tone ?? "neutral";
  const text = label ?? mapped?.label ?? status?.replace(/_/g, " ").toLowerCase() ?? "";
  return (
    <span className={cn("inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full ps-1.5 pe-2 text-[11px] font-medium leading-none ring-1 ring-inset", TONE_CLASSES[t], className)}>
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", DOT_CLASSES[t])} />
      {tr(text)}
    </span>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return <StatusBadge tone="warning" label={tr("Demo record")} className={className} />;
}
