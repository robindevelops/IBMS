import type { Metadata } from "next";
import { InventoryOverviewView } from "@/features/inventory/inventory-overview-view";

export const metadata: Metadata = { title: "Inventory" };

export default function Page() {
  return <InventoryOverviewView />;
}
