"use client";

import Link from "next/link";
import { BookUser, FileText, HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PaymentDialog } from "@/components/business/payment-dialog";
import { DetailList, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money, Qty } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { PAYMENT_METHOD_LABELS, UNIT_LABELS, formatDate } from "@/lib/domain/format";
import { invoiceTotals, lineTotal } from "@/lib/domain/invoice";
import { returnValue } from "@/lib/domain/ledger";
import { BillStatusBadge, billRow } from "./bill-rows";

/** One bill as a record: what it was for, what was paid, what is pending, and a way back to the khata. */
export function BillDetailView({ id }: { id: string }) {
  const { state, derived } = useData();
  const invoice = state.salesInvoices.find((i) => i.id === id);
  if (!invoice || invoice.status === "DRAFT") return <RecordNotFound entity="Bill" backHref="/bills" backLabel="Back to bills" />;

  const row = billRow(state, derived, invoice);
  const customer = row.customer;
  const hasKhata = !!customer && !customer.isWalkIn;
  const totals = invoiceTotals(invoice);
  const withBill = state.payments.filter((p) => p.documentId === invoice.id && p.partyType === "CUSTOMER");
  const returns = state.salesReturns.filter((r) => r.invoiceId === invoice.id);
  const paidOnAccount = Math.max(0, row.paid - withBill.filter((p) => p.direction === "RECEIPT").reduce((s, p) => s + p.amount, 0));
  const khataBalance = hasKhata ? (derived.receivables.byCustomer.get(customer.id)?.balance ?? 0) : null;
  const cancelled = row.state === "CANCELLED";

  return (
    <>
      <PageHeader
        title={`Bill ${invoice.number}`}
        breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: invoice.number }]}
        description={`${invoice.customerName} · ${formatDate(invoice.date)} · ${invoice.kind === "MACHINE_SERVICE" ? "Machine service" : "Goods"}`}
        meta={
          <>
            <BillStatusBadge state={row.state} />
            {invoice.createdInSession ? <DemoBadge /> : <StatusBadge tone="neutral" label="Sample data" />}
          </>
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={`/sales/invoices/${invoice.id}`}>
                <FileText /> Printable invoice
              </Link>
            </Button>
            {hasKhata && !cancelled && row.pending > 0 && (
              <PaymentDialog
                partyType="CUSTOMER"
                partyId={customer.id}
                documentId={invoice.id}
                defaultAmount={Math.round(row.pending)}
                trigger={
                  <Button variant="outline" size="sm">
                    <HandCoins /> Record payment
                  </Button>
                }
              />
            )}
            {hasKhata && (
              <Button asChild size="sm">
                <Link href={`/customers/${customer.id}`}>
                  <BookUser /> Open {customer.businessName} khata
                </Link>
              </Button>
            )}
          </>
        }
      />

      {cancelled && (
        <InfoNote tone="warning" className="mb-4">
          This bill was cancelled{invoice.cancelReason ? <> (reason: <strong>{invoice.cancelReason}</strong>)</> : null}. It stays on record but is not counted in billed amounts or the customer&apos;s balance.
        </InfoNote>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Bill amount" emphasis="primary" value={<Money value={row.total} />} hint={`${invoice.lines.length} item${invoice.lines.length === 1 ? "" : "s"}${totals.tax > 0 ? ` · incl. Rs ${Math.round(totals.tax).toLocaleString("en-US")} tax` : ""}`} />
        <StatCard label="Paid" emphasis="success" value={<Money value={row.paid} />} hint={withBill.length ? "Includes payment taken with the bill" : row.paid > 0 ? "From later payments on account" : "Nothing paid yet"} />
        <StatCard label="Returns credited" value={<Money value={row.returned} />} hint={returns.length ? `${returns.length} return${returns.length === 1 ? "" : "s"}` : "No returns"} />
        <StatCard label="Pending on this bill" emphasis={row.pending > 0 ? "danger" : "success"} value={<Money value={row.pending} />} hint={row.pending > 0 ? "Still to be received" : cancelled ? "Cancelled" : "Fully settled"} />
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <SectionCard title="What was billed" contentClassName="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-end">Qty</TableHead>
                  <TableHead className="text-end">Rate</TableHead>
                  <TableHead className="hidden text-end md:table-cell">Discount</TableHead>
                  <TableHead className="text-end">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.lines.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="max-w-[320px] whitespace-normal">{l.description}</TableCell>
                    <TableCell className="text-end"><Qty value={l.qty} unit={UNIT_LABELS[l.unit]} weightKg={l.weightKg} /></TableCell>
                    <TableCell className="text-end"><Money value={l.unitPrice} />{l.priceBasis === "KG" && <span className="text-xs text-muted-foreground"> /kg</span>}</TableCell>
                    <TableCell className="hidden text-end md:table-cell"><Money value={l.discount} hideZero /></TableCell>
                    <TableCell className="text-end"><Money value={lineTotal(l)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                {totals.invoiceDiscount > 0 && <SummaryRow label="Bill discount"><Money value={-totals.invoiceDiscount} /></SummaryRow>}
                {totals.charges > 0 && <SummaryRow label="Delivery / other charges"><Money value={totals.charges} /></SummaryRow>}
                <SummaryRow label="Bill total" strong><Money value={totals.grandTotal} className="font-semibold" /></SummaryRow>
              </TableFooter>
            </Table>
          </div>
          {invoice.notes && <p className="border-t px-5 py-3 text-sm text-muted-foreground">Note: {invoice.notes}</p>}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Payment record" contentClassName="p-0">
            <ul className="divide-y text-sm">
              {withBill.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                  <div>
                    <div className="font-medium">{p.direction === "RECEIPT" ? "Paid with bill" : "Refund"}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatDate(p.date)} · {PAYMENT_METHOD_LABELS[p.method]} · <span className="num">{p.number}</span>
                    </div>
                  </div>
                  <Money value={p.direction === "RECEIPT" ? p.amount : -p.amount} colorize />
                </li>
              ))}
              {paidOnAccount > 0.5 && (
                <li className="flex items-center justify-between gap-2 px-5 py-2.5">
                  <div>
                    <div className="font-medium">Cleared by later payments</div>
                    <div className="text-xs text-muted-foreground">Payments on account, oldest bills cleared first</div>
                  </div>
                  <Money value={paidOnAccount} className="text-success" />
                </li>
              )}
              {returns.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                  <div>
                    <div className="font-medium">Return</div>
                    <div className="text-xs text-muted-foreground">
                      {formatDate(r.date)} · {r.reason}
                    </div>
                  </div>
                  <Money value={-returnValue(r)} colorize />
                </li>
              ))}
              {!withBill.length && paidOnAccount <= 0.5 && !returns.length && <li className="px-5 py-3 text-xs text-muted-foreground">No payment recorded against this bill yet.</li>}
              <li className="flex items-center justify-between gap-2 bg-muted/40 px-5 py-2.5 font-medium">
                <span>Pending</span>
                <Money value={row.pending} className={row.pending > 0 ? "text-destructive" : ""} />
              </li>
            </ul>
          </SectionCard>

          <SectionCard title="Customer">
            <DetailList
              columns={1}
              items={[
                { label: "Name", value: hasKhata ? <Link href={`/customers/${customer.id}`} className="text-primary hover:underline">{customer.businessName}</Link> : invoice.customerName },
                ...(hasKhata
                  ? [
                      { label: "Contact", value: `${customer.name} · ${customer.phone}` },
                      { label: "Khata balance today", value: <Money value={khataBalance ?? 0} className={(khataBalance ?? 0) > 0 ? "font-semibold text-destructive" : ""} /> },
                    ]
                  : [{ label: "Account", value: "Walk-in customer, no khata" }]),
                { label: "Recorded by", value: derived.employeeById.get(invoice.salespersonId)?.name },
              ]}
            />
          </SectionCard>
        </div>
      </div>
    </>
  );
}

function SummaryRow({ label, strong, children }: { label: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <TableRow className={strong ? "font-semibold" : "text-muted-foreground"}>
      <TableCell colSpan={3} className="text-end">{label}</TableCell>
      <TableCell className="hidden md:table-cell" />
      <TableCell className="text-end">{children}</TableCell>
    </TableRow>
  );
}
