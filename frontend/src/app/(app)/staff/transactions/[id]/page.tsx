import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { EmployeeReceiptView } from "@/features/employees/receipt";

export const metadata: Metadata = { title: "Employee receipt" };

export default function Page({ params }: PageProps<"/staff/transactions/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <EmployeeReceiptView id={id} />)}</Suspense>;
}
