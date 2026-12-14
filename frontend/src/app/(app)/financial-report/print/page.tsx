import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { FinancialPrintView } from "@/features/financial-report/print-view";

export const metadata: Metadata = { title: "Financial report · print" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState rows={6} />}>
      <FinancialPrintView />
    </Suspense>
  );
}
