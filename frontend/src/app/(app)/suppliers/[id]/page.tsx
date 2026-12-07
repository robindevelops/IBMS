import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { SupplierDetailView } from "@/features/suppliers/supplier-views";

export const metadata: Metadata = { title: "Supplier" };

export default function Page({ params }: PageProps<"/suppliers/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <SupplierDetailView id={id} />)}</Suspense>;
}
