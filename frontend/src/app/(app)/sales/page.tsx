import type { Metadata } from "next";
import { SalesOverviewView } from "@/features/sales/sales-overview-view";

export const metadata: Metadata = { title: "Sales" };

export default function Page() {
  return <SalesOverviewView />;
}
