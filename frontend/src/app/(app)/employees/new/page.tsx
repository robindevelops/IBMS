import type { Metadata } from "next";
import { NewEmployeeView } from "@/features/employees/employee-form";

export const metadata: Metadata = { title: "Add Employee" };

export default function Page() {
  return <NewEmployeeView />;
}
