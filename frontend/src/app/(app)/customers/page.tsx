import type { Metadata } from "next";
import { CustomersListView } from "@/features/customers/customers-list-view";

export const metadata: Metadata = { title: "Customers" };

export default function Page() {
  return <CustomersListView />;
}
