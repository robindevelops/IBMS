import type { Metadata } from "next";
import { SupplierOutstandingView } from "@/features/suppliers/supplier-views";

export const metadata: Metadata = { title: "Supplier Outstanding" };

export default function Page() {
  return <SupplierOutstandingView />;
}
