import type { Metadata } from "next";
import { NewSupplierView } from "@/features/suppliers/supplier-views";

export const metadata: Metadata = { title: "Add Supplier" };

export default function Page() {
  return <NewSupplierView />;
}
