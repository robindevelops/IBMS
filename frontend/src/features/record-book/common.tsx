"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { StatusBadge, type Tone } from "@/components/shared/status-badge";
import { CircleAlert } from "lucide-react";
import { OFFLINE } from "@/lib/api/client";
import type { ApiState } from "@/lib/api/use-api";
import type { PartyType, PaymentState } from "@/lib/api/types";
import { tr } from "@/lib/i18n";

export const PARTY_LABELS: Record<PartyType, string> = {
  RETAIL: "Retail",
  WHOLESALE: "Wholesale / dealer",
  TRAILER_MAKER: "Trailer body maker",
  WORKSHOP: "Workshop",
  CONTRACTOR: "Contractor",
  MACHINE_CLIENT: "Press machine client",
  OTHER: "Other",
};

const BILL_TONES: Record<PaymentState, Tone> = { PAID: "success", PARTIAL: "warning", PENDING: "danger", CANCELLED: "neutral" };
export const BILL_STATE_LABELS: Record<PaymentState, string> = { PAID: "Paid", PARTIAL: "Partially paid", PENDING: "Pending", CANCELLED: "Cancelled" };

export function BillStateBadge({ state }: { state: PaymentState }) {
  return <StatusBadge tone={BILL_TONES[state]} label={tr(BILL_STATE_LABELS[state])} />;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isRecordId = (id: string) => UUID.test(id);

/** Today's date in Pakistan, as YYYY-MM-DD. Used as the default date on new entries. */
export function todayPK(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** One key per form opening: a retried or double-clicked save can't create a second record. */
export function useIdempotencyKey(): [string, () => void] {
  const [key, setKey] = useState(() => crypto.randomUUID());
  return [key, () => setKey(crypto.randomUUID())];
}

/** Renders loading / error / not-found for an API read, then the content. */
export function Loaded<T>({ state, entity, backHref, children, rows }: { state: ApiState<T>; entity?: string; backHref?: string; children: (data: T) => ReactNode; rows?: number }) {
  if (state.data !== undefined) return <>{children(state.data)}</>;
  if (state.error) {
    if (state.error.status === 404 || (state.error.status === 400 && entity)) return <NotFound entity={tr(entity ?? "Record")} backHref={backHref ?? "/"} />;
    if (state.error.status === 403) return <ErrorState title={tr("Not available for your role")} description={tr("Ask the owner if you need access to this screen.")} />;
    return <ErrorState title={tr(state.error.code === OFFLINE ? "Can't reach the IBMS server" : "Couldn't load this")} description={tr(state.error.message)} onRetry={state.reload} />;
  }
  return <LoadingState rows={rows} />;
}

export function NotFound({ entity, backHref }: { entity: string; backHref: string }) {
  return (
    <EmptyState
      icon={CircleAlert}
      title={tr(`${entity} not found`)}
      description={tr(`There is no such ${entity.toLowerCase()} in the record book. Links from the sample modules point to fictional records that are not part of your real data.`)}
      action={
        <Button asChild variant="outline" size="sm">
          <Link href={backHref}>{tr("Go back")}</Link>
        </Button>
      }
      className="rounded-2xl border border-border/70 bg-card shadow-sm"
    />
  );
}

/** +923001234567 → 0300-1234567 for display. */
export function displayPhone(phone: string | null): string {
  if (!phone) return "—";
  const national = phone.replace(/^\+92/, "0");
  return national.length === 11 && national.startsWith("03") ? `${national.slice(0, 4)}-${national.slice(4)}` : national;
}
