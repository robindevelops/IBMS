import type { Metadata } from "next";
import { RolesSettingsView } from "@/features/settings/settings-views";

export const metadata: Metadata = { title: "Roles & Permissions" };

export default function Page() {
  return <RolesSettingsView />;
}
