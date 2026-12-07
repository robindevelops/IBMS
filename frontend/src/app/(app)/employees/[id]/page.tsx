import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { EmployeeDetailView } from "@/features/employees/employee-views";

export const metadata: Metadata = { title: "Employee" };

export default function Page({ params }: PageProps<"/employees/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <EmployeeDetailView id={id} />)}</Suspense>;
}
