import type { Metadata } from "next";
import { CustomerOutstandingView } from "@/features/customers/customer-pages";

export const metadata: Metadata = { title: "Outstanding Balances" };

export default function Page() {
  return <CustomerOutstandingView />;
}
