import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { EmployeeProfileView } from "@/features/employees/employees";

export const metadata: Metadata = { title: "Employee" };

export default function Page({ params }: PageProps<"/staff/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <EmployeeProfileView id={id} />)}</Suspense>;
}
