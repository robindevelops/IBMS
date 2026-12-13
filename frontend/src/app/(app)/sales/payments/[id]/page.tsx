import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { PaymentDetailView } from "@/features/record-book/payments";

export const metadata: Metadata = { title: "Payment" };

export default function Page({ params }: PageProps<"/sales/payments/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <PaymentDetailView id={id} />)}</Suspense>;
}
