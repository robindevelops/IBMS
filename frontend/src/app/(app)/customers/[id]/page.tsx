import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { CustomerDetailView } from "@/features/customers/customer-detail-view";

export const metadata: Metadata = { title: "Customer" };

export default function Page({ params }: PageProps<"/customers/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <CustomerDetailView id={id} />)}</Suspense>;
}
