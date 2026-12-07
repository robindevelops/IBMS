import type { Metadata } from "next";
import { RolesView } from "@/features/employees/employee-views";

export const metadata: Metadata = { title: "Roles" };

export default function Page() {
  return <RolesView />;
}
