import type { Metadata } from "next";
import { FinancialReportsView } from "@/features/accounts/financial-reports-view";

export const metadata: Metadata = { title: "Financial Reports" };

export default function Page() {
  return <FinancialReportsView />;
}
