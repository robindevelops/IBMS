import type { Metadata } from "next";
import { ReportsCatalogView } from "@/features/reports/report-views";

export const metadata: Metadata = { title: "Reports" };

export default function Page() {
  return <ReportsCatalogView />;
}
