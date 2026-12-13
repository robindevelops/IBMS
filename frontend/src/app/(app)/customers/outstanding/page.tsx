import type { Metadata } from "next";
import { CustomerOutstandingView } from "@/features/record-book/customers";

export const metadata: Metadata = { title: "Who Owes Us" };

export default function Page() {
  return <CustomerOutstandingView />;
}
