import type { Metadata } from "next";
import { TaxSettingsView } from "@/features/settings/settings-views";

export const metadata: Metadata = { title: "Tax" };

export default function Page() {
  return <TaxSettingsView />;
}
