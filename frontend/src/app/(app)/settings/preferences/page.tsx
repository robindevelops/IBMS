import type { Metadata } from "next";
import { PreferencesView } from "@/features/settings/settings-views";

export const metadata: Metadata = { title: "System Preferences" };

export default function Page() {
  return <PreferencesView />;
}
