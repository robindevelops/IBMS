import type { Metadata } from "next";
import { PurchaseBillsView } from "@/features/purchases/purchase-views";

export const metadata: Metadata = { title: "All Purchases" };

export default function Page() {
  return <PurchaseBillsView />;
}
