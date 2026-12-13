import type { Metadata } from "next";
import { BillsListView } from "@/features/record-book/bills";

export const metadata: Metadata = { title: "Bills" };

export default function Page() {
  return <BillsListView />;
}
