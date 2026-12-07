import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { EditEmployeeView } from "@/features/employees/employee-form";

export const metadata: Metadata = { title: "Edit Employee" };

export default function Page({ params }: PageProps<"/employees/[id]/edit">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <EditEmployeeView id={id} />)}</Suspense>;
}
