import type { Metadata } from "next";
import { EmployeesView } from "@/features/employees/employees";

export const metadata: Metadata = { title: "Staff Advances & Eidi" };

export default function Page() {
  return <EmployeesView />;
}
