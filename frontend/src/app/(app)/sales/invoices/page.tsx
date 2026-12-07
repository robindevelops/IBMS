import type { Metadata } from "next";
import { InvoicesListView } from "@/features/sales/invoices-list-view";

export const metadata: Metadata = { title: "All Invoices" };

export default function Page() {
  return <InvoicesListView />;
}
