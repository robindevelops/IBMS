"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Ban, FileDown, HandCoins, MessageCircle, Printer, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InvoiceDocument } from "@/components/business/invoice-document";
import { PaymentDialog } from "@/components/business/payment-dialog";
import { ConfirmationDialog, DetailList, FutureFeatureButton, InfoNote, SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { DemoBadge, StatusBadge } from "@/components/shared/status-badge";
import { RecordNotFound } from "@/components/shared/states";
import { useData } from "@/lib/data/store";
import { invoiceRow } from "@/lib/data/selectors";
import { PAYMENT_METHOD_LABELS, formatDate } from "@/lib/domain/format";
import { customerLedger, returnValue } from "@/lib/domain/ledger";
import { SalesReturnDialog } from "./sales-return-dialog";

export function InvoiceDetailView({ id }: { id: string }) {
  const { state, derived, actions } = useData();
  const invoice = state.salesInvoices.find((i) => i.id === id);

  const previousBalance = useMemo(() => {
    if (!invoice) return null;
    const entry = customerLedger(state, invoice.customerId).find((e) => e.id === `inv-${invoice.id}`);
    return entry ? entry.balance - entry.debit + entry.credit : null;
  }, [state, invoice]);

  if (!invoice) return <RecordNotFound entity="Invoice" backHref="/sales/invoices" backLabel="Back to all invoices" />;

  const row = invoiceRow(invoice, derived);
  const customer = derived.customerById.get(invoice.customerId);
  const salesperson = derived.employeeById.get(invoice.salespersonId);
  const atSale = state.payments.filter((p) => p.documentId === invoice.id && p.direction === "RECEIPT");
  const receivedAtSale = atSale.reduce((s, p) => s + p.amount, 0);
  const refunds = state.payments.filter((p) => p.documentId === invoice.id && p.direction === "DISBURSEMENT");
  const returns = state.salesReturns.filter((r) => r.invoiceId === invoice.id);
  const journal = derived.journal.filter((j) => j.sourceId === invoice.id);
  const isPosted = invoice.status === "POSTED";
  const machineJob = state.machineJobs.find((j) => j.invoiceId === invoice.id);

  return (
    <>
      <PageHeader
        title={invoice.number}
        breadcrumbs={[{ label: "Sales", href: "/sales" }, { label: "All Invoices", href: "/sales/invoices" }, { label: invoice.number }]}
        description={`${invoice.kind === "MACHINE_SERVICE" ? "Machine service invoice" : "Sales invoice"} · ${invoice.customerName} · ${formatDate(invoice.date)}`}
        meta={
          <>
            <StatusBadge status={invoice.status} />
            {isPosted && <StatusBadge status={row.paymentState} />}
            {invoice.createdInSession ? <DemoBadge /> : <StatusBadge tone="neutral" label="Sample data" />}
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
            <FutureFeatureButton feature="PDF download">
              <FileDown /> PDF
            </FutureFeatureButton>
            <FutureFeatureButton feature="Sending invoices on WhatsApp">
              <MessageCircle /> WhatsApp
            </FutureFeatureButton>
            {isPosted && customer && !customer.isWalkIn && row.outstanding > 0 && (
              <PaymentDialog
                partyType="CUSTOMER"
                partyId={customer.id}
                documentId={invoice.id}
                defaultAmount={Math.round(row.outstanding)}
                trigger={
                  <Button variant="outline" size="sm">
                    <HandCoins /> Receive payment
                  </Button>
                }
              />
            )}
            {isPosted && invoice.kind === "GOODS" && (
              <SalesReturnDialog
                invoiceId={invoice.id}
                trigger={
                  <Button variant="outline" size="sm">
                    <Undo2 /> Return
                  </Button>
                }
              />
            )}
            {isPosted && (
              <ConfirmationDialog
                trigger={
                  <Button variant="outline" size="sm" className="text-destructive hover:text-destructive">
                    <Ban /> Cancel invoice
                  </Button>
                }
                title={`Cancel ${invoice.number}?`}
                description={
                  <div className="space-y-2">
                    <p>The invoice stays on record marked CANCELLED. Stock is put back and the customer&apos;s khata is reversed. This cannot be undone.</p>
                    {receivedAtSale > 0 && <p className="font-medium text-foreground">Rs {receivedAtSale.toLocaleString("en-US")} received with this bill stays on the customer&apos;s account as a credit. Refund it separately if needed.</p>}
                    {returns.length > 0 && <p className="font-medium text-destructive">This invoice already has returns. Cancelling would double-count them, so cancel is blocked.</p>}
                  </div>
                }
                confirmLabel="Cancel invoice"
                destructive
                requireReason
                onConfirm={(reason) => {
                  if (returns.length > 0) {
                    toast.error("Invoice has returns and cannot be cancelled");
                    return;
                  }
                  actions.cancelSalesInvoice(invoice.id, reason);
                  toast.success(`${invoice.number} cancelled (demo)`, { description: "Stock, khata and accounts were reversed in this browser session." });
                }}
              />
            )}
          </>
        }
      />

      {invoice.status === "CANCELLED" && (
        <InfoNote tone="warning" className="no-print mb-4">
          Cancelled. Reason: <strong>{invoice.cancelReason || "not recorded"}</strong>. The original stays visible for audit; its effect on stock, khata and accounts has been reversed.
        </InfoNote>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="overflow-x-auto rounded-lg border bg-white shadow-xs">
          <div className="min-w-[720px]">
            <InvoiceDocument
              title={invoice.kind === "MACHINE_SERVICE" ? "Service Invoice" : "Sales Invoice"}
              number={invoice.number}
              date={invoice.date}
              customer={customer}
              customerName={invoice.customerName}
              salesperson={salesperson?.name}
              lines={invoice.lines.map((l) => ({ ...l, sku: derived.productById.get(l.productId)?.sku }))}
              invoiceDiscount={invoice.invoiceDiscount}
              charges={invoice.charges}
              paid={receivedAtSale}
              previousBalance={customer && !customer.isWalkIn ? previousBalance : null}
              notes={invoice.notes}
              status={invoice.status}
            />
          </div>
        </div>

        <div className="no-print space-y-4">
          <SectionCard title="Settlement">
            <dl className="space-y-1.5 text-sm">
              <Line label="Invoice total"><Money value={row.total} className="font-semibold" /></Line>
              <Line label="Settled (FIFO)"><Money value={row.paid} /></Line>
              <Line label="Outstanding"><Money value={row.outstanding} className={row.outstanding > 0 ? "font-semibold text-destructive" : ""} /></Line>
              <div className="border-t pt-1.5" />
              <Line label="Cost of goods"><Money value={row.cost} /></Line>
              <Line label="Gross profit"><Money value={row.profit} colorize /></Line>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              Payments on account settle the oldest invoices first (FIFO). Paying a specific invoice is planned for the backend phase.
            </p>
          </SectionCard>

          <SectionCard title="Details">
            <DetailList
              columns={1}
              items={[
                { label: "Customer", value: customer ? <Link className="text-primary hover:underline" href={customer.isWalkIn ? "/customers" : `/customers/${customer.id}`}>{invoice.customerName}</Link> : invoice.customerName },
                { label: "Salesperson", value: salesperson?.name },
                { label: "Warehouse", value: derived.warehouseById.get(invoice.warehouseId)?.name },
                ...(machineJob ? [{ label: "Machine job", value: <Link className="text-primary hover:underline" href={`/machines/jobs/${machineJob.id}`}>{machineJob.number}</Link> }] : []),
              ]}
            />
          </SectionCard>

          <SectionCard title={`Payments with this bill (${atSale.length + refunds.length})`} contentClassName="p-0">
            {atSale.length + refunds.length === 0 ? (
              <p className="px-4 py-3 text-xs text-muted-foreground">Nothing was received at the time of sale.</p>
            ) : (
              <ul className="divide-y text-sm">
                {[...atSale, ...refunds].map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <div>
                      <div className="num font-medium">{p.number}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatDate(p.date)} · {PAYMENT_METHOD_LABELS[p.method]} {p.reference && `· ${p.reference}`}
                      </div>
                    </div>
                    <Money value={p.direction === "RECEIPT" ? p.amount : -p.amount} colorize />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {returns.length > 0 && (
            <SectionCard title={`Returns (${returns.length})`} contentClassName="p-0">
              <ul className="divide-y text-sm">
                {returns.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <div>
                      <div className="num font-medium">{r.number}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatDate(r.date)} · {r.settlement === "CASH_REFUND" ? "Cash refund" : "Khata credit"} · {r.reason}
                      </div>
                    </div>
                    <Money value={-returnValue(r)} colorize />
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}

          <SectionCard title="Accounting entries" description="Generated automatically from this document" contentClassName="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-4">Account</TableHead>
                  <TableHead className="text-end">Dr</TableHead>
                  <TableHead className="pe-4 text-end">Cr</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {journal.flatMap((j) =>
                  j.lines.map((l, i) => (
                    <TableRow key={`${j.id}-${i}`} className="text-xs">
                      <TableCell className="ps-4">
                        <span className="num text-muted-foreground">{l.accountCode}</span> {state.ledgerAccounts.find((a) => a.code === l.accountCode)?.name}
                      </TableCell>
                      <TableCell className="text-end">{l.debit ? <Money value={l.debit} decimals={0} /> : ""}</TableCell>
                      <TableCell className="pe-4 text-end">{l.credit ? <Money value={l.credit} decimals={0} /> : ""}</TableCell>
                    </TableRow>
                  )),
                )}
              </TableBody>
            </Table>
            <div className="border-t px-4 py-2 text-xs">
              <Link href="/accounts/journal" className="text-primary hover:underline">
                Open journal
              </Link>
            </div>
          </SectionCard>
        </div>
      </div>
    </>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
