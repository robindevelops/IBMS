import type { Metadata } from "next";
import { NewCustomerView } from "@/features/record-book/customers";

export const metadata: Metadata = { title: "Add Customer" };

export default function Page() {
  return <NewCustomerView />;
}
