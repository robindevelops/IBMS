import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { PurchaseDetailView } from "@/features/purchases/purchase-views";

export const metadata: Metadata = { title: "Purchase Bill" };

export default function Page({ params }: PageProps<"/purchases/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <PurchaseDetailView id={id} />)}</Suspense>;
}
