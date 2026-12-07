import type { Metadata } from "next";
import { LowStockView } from "@/features/inventory/low-stock-view";

export const metadata: Metadata = { title: "Low Stock" };

export default function Page() {
  return <LowStockView />;
}
