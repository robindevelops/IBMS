import type { Metadata } from "next";
import { ExpenseCategoriesView } from "@/features/expenses/expense-views";

export const metadata: Metadata = { title: "Expense Categories" };

export default function Page() {
  return <ExpenseCategoriesView />;
}
