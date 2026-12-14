"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { TrendChart, CHART_COLORS } from "@/components/charts/charts";
import { ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api/client";
import { useCan } from "@/lib/api/session";
import { formatMoney } from "@/lib/domain/format";
import { tr } from "@/lib/i18n";
import { REPORTS, buildReport, type ReportDoc, type ReportId } from "./reports";

const isDate = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** A clean, printable version of one report. The browser's print dialog saves it as a PDF. */
export function FinancialPrintView() {
  const params = useSearchParams();
  const canSeeStaff = useCan("employees.view");
  const canSee = useCan("accounts.view");
  const id = params.get("report") as ReportId | null;
  const from = params.get("from");
  const to = params.get("to");
  const valid = !!id && REPORTS.some((r) => r.id === id) && isDate(from) && isDate(to) && from <= to;
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!valid || !canSee) return;
    let live = true;
    buildReport(id!, { from: from!, to: to! }, { canSeeStaff })
      .then((d) => live && setDoc(d))
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [valid, canSee, id, from, to, canSeeStaff]);

  useEffect(() => {
    if (!doc) return;
    // Give the chart a moment to draw before the print dialog opens.
    const t = setTimeout(() => window.print(), 900);
    return () => clearTimeout(t);
  }, [doc]);

  if (!canSee) return <ErrorState title={tr("Not available for your role")} description={tr("Ask the owner if you need access to financial reports.")} />;
  if (!valid) return <ErrorState title={tr("This report link is not complete")} description={tr("Open the report again from the Financial Report page.")} />;
  if (error) return <ErrorState title={tr("Couldn't build the report")} description={tr(error)} />;
  if (!doc) return <LoadingState rows={6} />;

  const money = (v: number | string) => (typeof v === "number" ? formatMoney(v, { decimals: 0 }) : v);
  return (
    <div className="mx-auto max-w-[960px]">
      <div className="no-print mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{tr("Choose “Save as PDF” in the print dialog to keep a PDF copy.")}</p>
        <Button onClick={() => window.print()}>
          <Printer /> {tr("Print / save PDF")}
        </Button>
      </div>
      <article className="print-area rounded-2xl border border-border bg-white p-8 text-[13px] text-black shadow-sm print:rounded-none print:border-0 print:p-0">
        <header className="mb-6 flex items-end justify-between gap-6 border-b-2 border-black pb-3">
          <div>
            <div className="text-xs font-semibold tracking-widest uppercase">{tr("Ittehad Iron & Hardware Store")}</div>
            <h1 className="mt-1 text-2xl font-bold">{tr(doc.title)}</h1>
          </div>
          <div className="text-end text-xs">
            <div className="font-semibold">{tr(doc.period)}</div>
            <div className="text-neutral-600">{tr(`Generated ${doc.generated}`)}</div>
          </div>
        </header>

        {doc.figures.length > 0 && (
          <section className="mb-6 grid grid-cols-3 gap-2">
            {doc.figures.map(([label, value]) => (
              <div key={label} className="rounded-md border border-neutral-300 px-3 py-2 [break-inside:avoid]">
                <div className="text-[10px] font-semibold tracking-wide text-neutral-600 uppercase">{tr(label)}</div>
                <div className="num mt-0.5 text-base font-bold">{tr(money(value))}</div>
              </div>
            ))}
          </section>
        )}

        {doc.chart && doc.chart.data.length > 0 && (
          <section className="mb-6 [break-inside:avoid]">
            <TrendChart data={doc.chart.data} xKey={doc.chart.xKey} height={240} series={doc.chart.series.map((s, i) => ({ ...s, color: CHART_COLORS[i % CHART_COLORS.length] }))} />
          </section>
        )}

        {doc.tables.map((t) => {
          const [head, ...rows] = t.rows;
          return (
            <section key={t.name} className="mb-6">
              <h2 className="mb-2 text-sm font-bold">{tr(t.heading)}</h2>
              <table className="w-full border-collapse text-[11.5px]">
                <thead>
                  <tr>
                    {(head ?? []).map((h, i) => (
                      <th key={i} className={`border-b border-black px-1.5 py-1 font-semibold ${i === 0 ? "text-start" : "text-end"}`}>{tr(String(h ?? ""))}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, ri) => (
                    <tr key={ri} className="[break-inside:avoid] even:bg-neutral-50">
                      {r.map((c, ci) => (
                        <td key={ci} className={`border-b border-neutral-200 px-1.5 py-1 ${ci === 0 ? "text-start" : "num text-end"}`}>
                          {typeof c === "number" ? (t.moneyCols?.includes(ci) ? formatMoney(c, { decimals: 0 }) : c.toLocaleString("en-US")) : tr(String(c ?? ""))}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={(head ?? []).length} className="py-3 text-center text-neutral-500">{tr("Nothing recorded")}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          );
        })}

        {doc.notes.length > 0 && (
          <section className="mt-8 border-t border-neutral-300 pt-3 text-[11px] leading-relaxed text-neutral-700 [break-inside:avoid]">
            <h2 className="mb-1 font-bold text-black">{tr("Notes on these figures")}</h2>
            <ul className="list-disc space-y-1 ps-4">
              {doc.notes.map((n) => (
                <li key={n}>{tr(n)}</li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </div>
  );
}
