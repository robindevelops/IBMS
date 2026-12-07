import type { Metadata } from "next";
import { PurchasesOverviewView } from "@/features/purchases/purchase-views";

export const metadata: Metadata = { title: "Purchases" };

export default function Page() {
  return <PurchasesOverviewView />;
}
