import type { Metadata } from "next";
import { PaymentsListView } from "@/features/record-book/payments";

export const metadata: Metadata = { title: "Payments Received" };

export default function Page() {
  return <PaymentsListView />;
}
