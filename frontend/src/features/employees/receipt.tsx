"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, PenLine, Printer, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ConfirmationDialog, InfoNote } from "@/components/shared/misc";
import { PageHeader } from "@/components/shared/page-header";
import { api, errorMessage } from "@/lib/api/client";
import { rs } from "@/lib/api/money";
import { useCan } from "@/lib/api/session";
import { refreshAll, useApi } from "@/lib/api/use-api";
import { METHOD_LABELS } from "@/lib/api/types";
import { formatDate } from "@/lib/domain/format";
import { Loaded } from "@/features/record-book/common";
import { SHOP_PROFILE } from "@/features/record-book/print/shop-profile";
import { SignaturePad } from "./signature-pad";
import { CATEGORY_LABELS, CATEGORY_TONE, TX_LABELS, formatDateTime, type EmployeeTxDetail } from "./shared";
import { tr } from "@/lib/i18n";

const pkr = (v: string) => `Rs ${rs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** One employee transaction: its A4 receipt with the signature, and the actions on it. */
export function EmployeeReceiptView({ id }: { id: string }) {
  const state = useApi<{ transaction: EmployeeTxDetail }>(`/employee-transactions/${id}`);
  const canPay = useCan("employees.pay");
  const canReverse = useCan("employees.reverse");

  return (
    <Loaded state={state} entity={tr("Transaction")} backHref="/staff">
      {({ transaction: t }) => {
        const reverse = async (reason: string) => {
          try {
            await api(`/employee-transactions/${t.id}/reverse`, { method: "POST", body: { reason } });
            refreshAll();
            toast.success(tr(`${t.number} reversed`), { description: tr("A reversing entry was added; the original stays on record.") });
          } catch (e) {
            toast.error(tr(errorMessage(e)));
          }
        };
        const download = () => {
          // The browser's print dialog saves a PDF ("Save as PDF"); the signature is also downloadable on its own.
          if (!t.signature) return;
          const a = document.createElement("a");
          a.href = t.signature.image;
          a.download = `${t.number}-signature.png`;
          a.click();
        };
        return (
          <>
            <PageHeader
              title={tr(`Receipt ${t.number}`)}
              breadcrumbs={[{ label: "Staff", href: "/staff" }, { label: t.employeeName, href: `/staff/${t.employeeId}` }, { label: t.number }]}
              description={tr(`${TX_LABELS[t.type]} · ${formatDate(t.date)}`)}
              actions={
                <div className="no-print flex flex-wrap gap-2">
                  {t.status === "POSTED" && canPay && <SignDialog tx={t} />}
                  <Button size="sm" className="h-8" onClick={() => window.print()}><Printer /> {tr("Print / save PDF")}</Button>
                  {t.signature && <Button variant="outline" size="sm" className="h-8" onClick={download}><Download /> {tr("Signature image")}</Button>}
                  {t.status === "POSTED" && canReverse && (
                    <ConfirmationDialog
                      trigger={<Button variant="outline" size="sm" className="h-8"><Undo2 /> {tr("Reverse")}</Button>}
                      title={tr(`Reverse ${t.number}?`)}
                      description={tr("Use this only for a mistake. A reversing entry puts the money back in the books; this receipt stays on record, marked reversed.")}
                      confirmLabel={tr("Reverse")}
                      destructive
                      requireReason
                      onConfirm={(reason) => void reverse(reason)}
                    />
                  )}
                </div>
              }
            />
            {!t.signature && t.status === "POSTED" && (
              <InfoNote className="no-print mb-4">{tr("Not signed yet. Ask")} {tr(t.employeeName)} {tr("to sign: tap")} <strong>{tr("Take signature")}</strong>.</InfoNote>
            )}
            <div className="overflow-x-auto pb-6">
              <Receipt t={t} />
            </div>
            {t.signatureHistory.length > 0 && (
              <div className="no-print mx-auto max-w-[210mm] rounded-xl border bg-card p-4 text-sm">
                <div className="mb-2 font-medium">{tr("Signature history")}</div>
                <p className="mb-2 text-xs text-muted-foreground">{tr("The signature on the receipt replaced earlier ones. Every earlier signature is kept, with who replaced it and why.")}</p>
                <ul className="space-y-1.5">
                  {t.signature && <li>{tr("Current: taken")} {tr(formatDateTime(t.signature.createdAt))} {tr("by")} {tr(t.signature.by)}{tr(t.signature.replaceReason ? ` — reason: ${t.signature.replaceReason}` : "")}</li>}
                  {t.signatureHistory.map((s) => (
                    <li key={s.id} className="text-muted-foreground">{tr("Earlier: taken")} {tr(formatDateTime(s.createdAt))} {tr("by")} {tr(s.by)}{tr(s.replaceReason ? ` — reason: ${s.replaceReason}` : "")} · <span className="num">{tr(s.sha256.slice(0, 12))}</span></li>
                  ))}
                </ul>
              </div>
            )}
            <p className="no-print mt-3 text-center text-xs text-muted-foreground">
              <Link href={`/staff/${t.employeeId}`} className="text-primary hover:underline">{tr("Back to")} {tr(t.employeeName)}</Link>
            </p>
          </>
        );
      }}
    </Loaded>
  );
}

function Receipt({ t }: { t: EmployeeTxDetail }) {
  const repayment = t.category === "REPAYMENT";
  const rows: Array<[string, React.ReactNode]> = [
    ["Employee", <span key="e"><strong>{tr(t.employeeName)}</strong> <span className="text-slate-500">({tr(t.employeeCode)}{tr(t.designation ? `, ${t.designation}` : "")})</span></span>],
    ["Transaction", <span key="t">{tr(TX_LABELS[t.type])} <span className={`ms-1 rounded border px-1.5 py-0.5 text-[10pt] ${CATEGORY_TONE[t.category]}`}>{tr(CATEGORY_LABELS[t.category])}</span></span>],
    ["Date", formatDate(t.date)],
    ["Recorded at", formatDateTime(t.createdAt)],
    [repayment ? "Received by" : "Paid by", `${METHOD_LABELS[t.method]} · ${t.accountName}`],
    ["Description", <span key="d" dir="auto">{tr(t.description)}</span>],
    ...(t.notes ? ([["Notes", <span key="n" dir="auto">{tr(t.notes)}</span>]] as Array<[string, React.ReactNode]>) : []),
  ];
  return (
    <div className="print-area relative mx-auto w-[210mm] min-h-[148mm] bg-white p-[14mm] font-sans text-[11pt] text-slate-900 shadow-md ring-1 ring-black/10 print:p-0 print:shadow-none print:ring-0">
      <style>{`@media print { @page { size: A4; margin: 14mm; } .print-area { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
        <div>
          <div className="text-[18pt] font-extrabold tracking-tight">{tr("Ittehad Iron & Hardware Store")}</div>
          <div className="text-[9.5pt] text-slate-600" dir="rtl">{tr(SHOP_PROFILE.nameUrduMain)} {tr(SHOP_PROFILE.nameUrduSub)} · {tr(SHOP_PROFILE.address)}</div>
          <div className="text-[9.5pt] text-slate-600">{tr(SHOP_PROFILE.phones.map((p) => p.number).join(" · "))}</div>
        </div>
        <div className="text-end">
          <div className="text-[13pt] font-bold uppercase tracking-wide">{tr(repayment ? "Repayment receipt" : "Payment receipt")}</div>
          <div className="num text-[11pt]">{tr(t.number)}</div>
        </div>
      </div>

      <div className="my-5 flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-5 py-4">
        <span className="text-[11pt] text-slate-600">{tr(repayment ? "Amount returned by the employee" : "Amount received by the employee")}</span>
        <span className="num text-[20pt] font-extrabold">{tr(pkr(t.amount))}</span>
      </div>

      <table className="w-full border-collapse text-[10.5pt]">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className="border-b border-slate-200">
              <th className="w-[38mm] py-2 pe-3 text-start align-top font-medium text-slate-500">{tr(k)}</th>
              <td className="py-2">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-4 text-[9.5pt] text-slate-600">
        {t.category === "RECOVERABLE" && "This is an advance. It is to be returned to the shop and is shown on the employee's balance until repaid."}
        {t.category === "NON_RECOVERABLE" && "This is a gift / payment from the shop. It is not a loan and is not to be returned."}
        {t.category === "REPAYMENT" && "This amount has been deducted from the employee's outstanding advance."}
      </p>

      <div className="mt-8 grid grid-cols-2 gap-10">
        <div>
          <div className="flex h-[30mm] items-end justify-center border-b border-slate-400">
            {t.signature ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.signature.image} alt={tr(`Signature of ${t.employeeName}`)} className="max-h-[28mm] max-w-full object-contain" />
            ) : (
              <span className="mb-2 text-[10pt] font-semibold text-amber-700">{tr("NOT SIGNED")}</span>
            )}
          </div>
          <div className="mt-1 text-[9.5pt]"><strong>{tr(t.employeeName)}</strong> {tr("— employee signature")}</div>
          {t.signature && <div className="text-[8pt] text-slate-500">{tr("Signed on screen")} {tr(formatDateTime(t.signature.createdAt))} {tr("· ref")} {tr(t.signature.sha256.slice(0, 12))}</div>}
        </div>
        <div>
          <div className="flex h-[30mm] items-end justify-center border-b border-slate-400" />
          <div className="mt-1 text-[9.5pt]"><strong>{tr(t.recordedBy)}</strong> {tr("— recorded / authorised by")}</div>
          <div className="text-[8pt] text-slate-500">{tr("Entered in IBMS")} {tr(formatDateTime(t.createdAt))}</div>
        </div>
      </div>

      {t.status === "REVERSED" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="-rotate-[18deg] rounded border-4 border-red-600/70 px-6 py-2 text-center text-red-600/80">
            <div className="text-[30pt] font-extrabold tracking-widest">{tr("REVERSED")}</div>
            <div className="text-[10pt]">{tr(t.reverseReason)}{tr(t.reversedBy ? ` — ${t.reversedBy}` : "")}</div>
          </div>
        </div>
      )}
      <div className="mt-8 border-t border-slate-200 pt-2 text-center text-[8pt] text-slate-400">{tr("Ittehad Business Management System ·")} {tr(t.number)}</div>
    </div>
  );
}

function SignDialog({ tx }: { tx: EmployeeTxDetail }) {
  const replacing = !!tx.signature;
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!image) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/employee-transactions/${tx.id}/signature`, { method: "POST", body: { image, reason: replacing ? reason.trim() : undefined } });
      refreshAll();
      toast.success(tr(replacing ? "Signature replaced; the old one is kept in the history" : "Signature saved"));
      setOpen(false);
      setImage(null);
      setReason("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={replacing ? "outline" : "default"} size="sm" className="h-8"><PenLine /> {tr(replacing ? "Replace signature" : "Take signature")}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{tr(tx.employeeName)} {tr("signs for")} {tr(pkr(tx.amount))}</DialogTitle>
          <DialogDescription>{tr(TX_LABELS[tx.type])} · {tr(formatDate(tx.date))} · {tr(tx.description)}</DialogDescription>
        </DialogHeader>
        {open && <SignaturePad onChange={setImage} />}
        {replacing && (
          <div className="space-y-1">
            <label htmlFor="sig-reason" className="text-sm font-medium">{tr("Why is the signature being replaced?")}</label>
            <Input id="sig-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr("e.g. Signed outside the box")} />
            <p className="text-xs text-muted-foreground">{tr("The current signature is not deleted: it stays in the history with this reason.")}</p>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{tr(error)}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{tr("Cancel")}</Button>
          <Button onClick={() => void save()} disabled={busy || !image || (replacing && reason.trim().length < 3)}>{tr("Save signature")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
