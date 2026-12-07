import type { Metadata } from "next";
import { PayablesView } from "@/features/accounts/accounts-views";

export const metadata: Metadata = { title: "Payables" };

export default function Page() {
  return <PayablesView />;
}
