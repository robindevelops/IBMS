import type { Metadata } from "next";
import { MovementsView } from "@/features/inventory/movements-view";

export const metadata: Metadata = { title: "Stock Movements" };

export default function Page() {
  return <MovementsView />;
}
