import type { Metadata } from "next";
import { ReceivablesView } from "@/features/accounts/accounts-views";

export const metadata: Metadata = { title: "Receivables" };

export default function Page() {
  return <ReceivablesView />;
}
