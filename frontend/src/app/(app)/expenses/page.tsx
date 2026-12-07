import type { Metadata } from "next";
import { ExpensesOverviewView } from "@/features/expenses/expense-views";

export const metadata: Metadata = { title: "Expenses" };

export default function Page() {
  return <ExpensesOverviewView />;
}
