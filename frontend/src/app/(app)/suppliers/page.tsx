import type { Metadata } from "next";
import { SuppliersListView } from "@/features/suppliers/supplier-views";

export const metadata: Metadata = { title: "Suppliers" };

export default function Page() {
  return <SuppliersListView />;
}
