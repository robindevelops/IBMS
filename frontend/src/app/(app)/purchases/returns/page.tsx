import type { Metadata } from "next";
import { PurchaseReturnsView } from "@/features/purchases/purchase-views";

export const metadata: Metadata = { title: "Purchase Returns" };

export default function Page() {
  return <PurchaseReturnsView />;
}
