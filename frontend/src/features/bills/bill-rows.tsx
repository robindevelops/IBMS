import { StatusBadge, type Tone } from "@/components/shared/status-badge";
import type { DataState } from "@/lib/data/state";
import type { Derived } from "@/lib/data/store";
import { invoiceRow } from "@/lib/data/selectors";
import { BILL_STATE_LABELS, billBreakdown, type BillPaymentState } from "@/lib/domain/finance";
import type { Customer, SalesInvoice } from "@/types/domain";

export interface BillRow {
  invoice: SalesInvoice;
  customer: Customer | undefined;
  total: number;
  paid: number;
  returned: number;
  pending: number;
  state: BillPaymentState;
}

/** One recorded bill with what was paid against it and what is still pending (FIFO, see ledger.ts). */
export function billRow(state: DataState, derived: Derived, invoice: SalesInvoice): BillRow {
  const r = invoiceRow(invoice, derived);
  const b = billBreakdown(state, invoice.id, r.total, r.outstanding, invoice.status === "CANCELLED");
  return {
    invoice,
    customer: derived.customerById.get(invoice.customerId),
    total: r.total,
    paid: b.paid,
    returned: b.returned,
    pending: b.pending,
    state: b.state,
  };
}

const TONES: Record<BillPaymentState, Tone> = { PAID: "success", PARTIAL: "warning", PENDING: "danger", CANCELLED: "neutral" };

export function BillStatusBadge({ state }: { state: BillPaymentState }) {
  return <StatusBadge tone={TONES[state]} label={BILL_STATE_LABELS[state]} />;
}
