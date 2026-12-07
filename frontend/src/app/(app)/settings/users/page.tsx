import type { Metadata } from "next";
import { UsersSettingsView } from "@/features/settings/settings-views";

export const metadata: Metadata = { title: "Users" };

export default function Page() {
  return <UsersSettingsView />;
}
