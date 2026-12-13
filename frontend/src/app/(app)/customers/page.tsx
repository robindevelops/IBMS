import type { Metadata } from "next";
import { CustomersListView } from "@/features/record-book/customers";

export const metadata: Metadata = { title: "Customers" };

export default function Page() {
  return <CustomersListView />;
}
