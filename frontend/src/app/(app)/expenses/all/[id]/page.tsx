import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { ExpenseDetailView } from "@/features/expenses/expense-views";

export const metadata: Metadata = { title: "Expense" };

export default function Page({ params }: PageProps<"/expenses/all/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <ExpenseDetailView id={id} />)}</Suspense>;
}
