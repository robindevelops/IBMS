import type { Metadata } from "next";
import { PurchaseOrdersView } from "@/features/purchases/purchase-orders-view";

export const metadata: Metadata = { title: "Purchase Orders" };

export default function Page() {
  return <PurchaseOrdersView />;
}
