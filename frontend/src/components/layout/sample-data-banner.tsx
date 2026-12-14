"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { FlaskConical } from "lucide-react";
import { tr } from "@/lib/i18n";

/** Screens that read and write the real record book through the API. Everything else still runs on sample data. */
export const LIVE_PREFIXES = ["/customers", "/bills", "/sales/payments", "/money-accounts", "/items", "/daybook", "/staff", "/financial-report"];
export const isLivePath = (p: string) => p === "/" || LIVE_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`));

export function SampleDataBanner() {
  return (
    <Suspense fallback={null}>
      <Banner />
    </Suspense>
  );
}

function Banner() {
  const pathname = usePathname();
  if (isLivePath(pathname)) return null;
  return (
    <div role="note" className="mb-4 flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm">
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-[oklch(0.55_0.14_60)]" />
      <div>
        <span className="font-medium">{tr("Sample data. Not your real records.")}</span>{tr(" ")}
        <span className="text-muted-foreground">{tr("This module isn't connected to the record book yet. Figures here are fictional and anything entered is lost on reload. The real records are under Dashboard, Customer Khata, Bills and Payments Received.")}</span>
      </div>
    </div>
  );
}
