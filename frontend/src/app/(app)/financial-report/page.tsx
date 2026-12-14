import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { FinancialReportView } from "@/features/financial-report/financial-report";

export const metadata: Metadata = { title: "Financial Report" };

export default function Page() {
  return (
    <Suspense fallback={<LoadingState rows={8} />}>
      <FinancialReportView />
    </Suspense>
  );
}
