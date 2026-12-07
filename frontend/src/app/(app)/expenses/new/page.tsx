import type { Metadata } from "next";
import { NewExpenseView } from "@/features/expenses/expense-form";

export const metadata: Metadata = { title: "Add Expense" };

export default function Page() {
  return <NewExpenseView />;
}
