import type { Metadata } from "next";
import { NewCustomerView } from "@/features/customers/customer-pages";

export const metadata: Metadata = { title: "Add Customer" };

export default function Page() {
  return <NewCustomerView />;
}
