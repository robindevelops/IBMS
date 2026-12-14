import type { Metadata } from "next";
import { EmployeeTransactionsView } from "@/features/employees/transactions";

export const metadata: Metadata = { title: "Employee transactions" };

export default function Page() {
  return <EmployeeTransactionsView />;
}
