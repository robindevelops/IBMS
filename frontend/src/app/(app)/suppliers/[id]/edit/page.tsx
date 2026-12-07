import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { EditSupplierView } from "@/features/suppliers/supplier-views";

export const metadata: Metadata = { title: "Edit Supplier" };

export default function Page({ params }: PageProps<"/suppliers/[id]/edit">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <EditSupplierView id={id} />)}</Suspense>;
}
