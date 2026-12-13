import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { BillPrintView } from "@/features/record-book/print/bill-print-view";

export const metadata: Metadata = { title: "Print bill" };

export default function Page({ params }: PageProps<"/bills/[id]/print">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <BillPrintView id={id} />)}</Suspense>;
}
