import type { Metadata } from "next";
import { AllExpensesView } from "@/features/expenses/expense-views";

export const metadata: Metadata = { title: "All Expenses" };

export default function Page() {
  return <AllExpensesView />;
}
