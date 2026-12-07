import type { Metadata } from "next";
import { InvoiceSettingsView } from "@/features/settings/settings-views";

export const metadata: Metadata = { title: "Invoice Settings" };

export default function Page() {
  return <InvoiceSettingsView />;
}
