import type { Metadata } from "next";
import { EmployeesListView } from "@/features/employees/employee-views";

export const metadata: Metadata = { title: "Employees" };

export default function Page() {
  return <EmployeesListView />;
}
