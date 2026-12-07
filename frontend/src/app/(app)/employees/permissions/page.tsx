import type { Metadata } from "next";
import { PermissionsView } from "@/features/employees/employee-views";

export const metadata: Metadata = { title: "Permissions" };

export default function Page() {
  return <PermissionsView />;
}
