"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InfoNote } from "@/components/shared/misc";
import { PageHeader } from "@/components/shared/page-header";
import { useApi } from "@/lib/api/use-api";
import type { Bill } from "@/lib/api/types";
import { Loaded, NotFound, isRecordId } from "../common";
import { BILL_PAGE_LAYOUT as L } from "./shop-profile";
import { CUSTOM_LIMITS, PAPER_SIZES, resolvePaper, usePaperChoice, type PaperChoice, type PaperSize } from "./paper-sizes";
import { PlainBill } from "./plain-bill";
import { BillSheet, billRows, paginate } from "./bill-sheet";
import { WhatsAppBillButton } from "../whatsapp-bill";
import { tr } from "@/lib/i18n";

export { BillPaper } from "./bill-sheet";

/** Paper size picker. The choice is remembered on this computer. */
function PaperPicker({ choice, setChoice, paper }: { choice: PaperChoice; setChoice: (p: Partial<PaperChoice>) => void; paper: PaperSize }) {
  const groups: { label: string; kind: PaperSize["kind"] }[] = [
    { label: "Your shop's bill design", kind: "shop" },
    { label: "Sheets", kind: "sheet" },
    { label: "Receipt rolls", kind: "roll" },
  ];
  return (
    <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3 rounded-xl border bg-card p-3">
      <div className="grid w-full gap-1.5 sm:w-[300px]">
        <Label htmlFor="paper-size">{tr("Paper size")}</Label>
        <Select value={choice.id} onValueChange={(id) => setChoice({ id })}>
          <SelectTrigger id="paper-size" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {groups.map((g, gi) => (
              <SelectGroup key={g.kind}>
                {gi > 0 && <SelectSeparator />}
                <SelectLabel>{tr(g.label)}</SelectLabel>
                {PAPER_SIZES.filter((p) => p.kind === g.kind).map((p) => (
                  <SelectItem key={p.id} value={p.id}>{tr(p.label)}</SelectItem>
                ))}
              </SelectGroup>
            ))}
            <SelectSeparator />
            <SelectItem value="custom">{tr("Custom size…")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {choice.id === "custom" && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="paper-w">{tr("Width (mm)")}</Label>
            <Input id="paper-w" type="number" inputMode="decimal" min={CUSTOM_LIMITS.minW} max={CUSTOM_LIMITS.maxW} className="w-28" value={choice.customWidthMm} onChange={(e) => setChoice({ customWidthMm: Number(e.target.value) })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="paper-h">{tr("Height (mm)")}</Label>
            <Input id="paper-h" type="number" inputMode="decimal" min={0} max={CUSTOM_LIMITS.maxH} className="w-28" value={choice.customHeightMm} onChange={(e) => setChoice({ customHeightMm: Number(e.target.value) })} />
          </div>
          <p className="basis-full text-xs text-muted-foreground">{tr("Height 0 = a roll: the page is as long as the bill. Width")} {CUSTOM_LIMITS.minW}–{CUSTOM_LIMITS.maxW} {tr("mm.")}</p>
        </>
      )}
      {PAPER_SIZES.find((p) => p.id === choice.id)?.kind === "sheet" && (
        <div className="flex h-9 items-center gap-2">
          <Switch id="landscape" checked={choice.landscape} onCheckedChange={(landscape) => setChoice({ landscape })} />
          <Label htmlFor="landscape" className="text-sm">{tr("Landscape")}</Label>
        </div>
      )}
      <p className="basis-full text-xs text-muted-foreground">
        {tr("Printing on")} <b>{tr(paper.label)}{tr(choice.landscape && paper.kind === "sheet" && choice.id !== "custom" ? " (landscape)" : "")}</b>{tr(". In the print window choose the same paper size and set margins to \"None\" or \"Default\"; scale 100%.")}
      </p>
    </div>
  );
}

/** A roll has no fixed height: measure the bill and make the page exactly that long. */
function useRollHeightMm(paper: PaperSize, deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (paper.kind !== "roll" || !ref.current) return;
    const el = ref.current;
    const measure = () => setH(Math.ceil((el.getBoundingClientRect().height * 25.4) / 96) + 2);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paper.kind, paper.widthMm, ...deps]);
  return { ref, heightMm: h };
}

export function BillPrintView({ id }: { id: string }) {
  const valid = isRecordId(id);
  const state = useApi<{ bill: Bill }>(valid ? `/bills/${id}` : null);
  const [showDesign, setShowDesign] = useState(true);
  if (!valid) return <NotFound entity={tr("Bill")} backHref="/bills" />;
  return (
    <Loaded state={state} entity={tr("Bill")} backHref="/bills">
      {({ bill: b }) => {
        return <PrintBody bill={b} showDesign={showDesign} setShowDesign={setShowDesign} />;
      }}
    </Loaded>
  );
}

function PrintBody({ bill: b, showDesign, setShowDesign }: { bill: Bill; showDesign: boolean; setShowDesign: (v: boolean) => void }) {
  const [choice, setChoice] = usePaperChoice();
  const paper = resolvePaper(choice);
  const { ref, heightMm } = useRollHeightMm(paper, [b.id, b.revision]);
  const pages = paginate(billRows(b));
  const pageCss =
    paper.kind === "shop"
      ? `@page { size: ${L.widthMm}mm ${L.heightMm}mm; margin: 0; }`
      : `@page { size: ${paper.widthMm}mm ${paper.heightMm ?? heightMm ?? 297}mm; margin: 0; }`;
  return (
    <>
      <style>{`@media print { ${pageCss} .bill-sheet, .plain-bill { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .bill-sheet { break-after: page; } .bill-sheet:last-child { break-after: auto; } .plain-bill { min-height: 0 !important; } }`}</style>
      <div className="no-print">
        <PageHeader
          title={tr(`Print bill ${b.number}`)}
          breadcrumbs={[{ label: "Bills", href: "/bills" }, { label: b.number, href: `/bills/${b.id}` }, { label: "Print" }]}
          description={tr("Choose the paper in your printer, check the preview, then print.")}
          actions={
            <>
              <Button asChild variant="outline" size="sm" className="h-8"><Link href={`/bills/${b.id}`}><ArrowLeft className="rtl:rotate-180" /> {tr("Back to bill")}</Link></Button>
              <WhatsAppBillButton bill={b} />
              <Button size="sm" className="h-8" onClick={() => window.print()}><Printer /> {tr("Print")}</Button>
            </>
          }
        />
        <PaperPicker choice={choice} setChoice={setChoice} paper={paper} />
        {paper.kind === "shop" ? (
          <>
            <InfoNote tone="warning" className="mb-3">
              <b>{tr("Preview layout, not yet measured.")}</b> {tr("The page size (A5 assumed) and the position of each line are estimated from your photo. On plain paper the whole design prints, so it looks like your bill. Don't print onto your real bill pages yet: send the measurements of a blank page first, and the text will be lined up exactly.")}
            </InfoNote>
            <div className="mb-4 flex items-center gap-2">
              <Switch id="show-design" checked={showDesign} onCheckedChange={setShowDesign} />
              <Label htmlFor="show-design" className="text-sm">
                {tr(showDesign ? "Full bill design (for plain paper)" : "Text only (for your printed bill pages, once measured)")}
              </Label>
            </div>
            {pages.length > 1 && (
              <InfoNote className="mb-3">{tr("This bill has more lines than fit on one page (")}{L.ruleCount} {tr("lines), so it prints on")} {pages.length} {tr("pages.")}</InfoNote>
            )}
          </>
        ) : paper.kind === "roll" ? (
          <InfoNote className="mb-3">{tr("Receipt roll: the page is made as long as this bill")}{tr(heightMm ? ` (${heightMm} mm)` : "")}{tr(", so the printer stops and cuts right after it.")}</InfoNote>
        ) : null}
      </div>
      <div className="overflow-x-auto pb-6">
        <div className="print-area flex w-max flex-col gap-6 print:gap-0">
          {paper.kind === "shop" ? (
            pages.map((rows, i) => <BillSheet key={i} bill={b} rows={rows} page={i + 1} pages={pages.length} showDesign={showDesign} />)
          ) : (
            <PlainBill ref={ref} bill={b} paper={paper} />
          )}
        </div>
      </div>
    </>
  );
}
