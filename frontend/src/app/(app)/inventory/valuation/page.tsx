import type { Metadata } from "next";
import { ValuationView } from "@/features/inventory/valuation-view";

export const metadata: Metadata = { title: "Stock Valuation" };

export default function Page() {
  return <ValuationView />;
}
