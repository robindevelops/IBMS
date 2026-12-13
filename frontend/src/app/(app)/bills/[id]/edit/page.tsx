import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { EditBillView } from "@/features/record-book/bills";

export const metadata: Metadata = { title: "Edit bill" };

export default function Page({ params }: PageProps<"/bills/[id]/edit">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <EditBillView id={id} />)}</Suspense>;
}
