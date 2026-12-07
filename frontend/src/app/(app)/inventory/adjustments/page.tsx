import type { Metadata } from "next";
import { AdjustmentsView } from "@/features/inventory/adjustments-view";

export const metadata: Metadata = { title: "Stock Adjustments" };

export default function Page() {
  return <AdjustmentsView />;
}
