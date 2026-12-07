import type { Metadata } from "next";
import { CurrencySettingsView } from "@/features/settings/settings-views";

export const metadata: Metadata = { title: "Currency" };

export default function Page() {
  return <CurrencySettingsView />;
}
