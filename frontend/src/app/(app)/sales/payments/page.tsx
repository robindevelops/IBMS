import type { Metadata } from "next";
import { SalesPaymentsView } from "@/features/sales/payments-view";

export const metadata: Metadata = { title: "Payment History" };

export default function Page() {
  return <SalesPaymentsView />;
}
