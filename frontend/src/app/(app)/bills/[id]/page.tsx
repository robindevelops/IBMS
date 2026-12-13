import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { BillDetailView } from "@/features/record-book/bills";

export const metadata: Metadata = { title: "Bill" };

export default function Page({ params }: PageProps<"/bills/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <BillDetailView id={id} />)}</Suspense>;
}
