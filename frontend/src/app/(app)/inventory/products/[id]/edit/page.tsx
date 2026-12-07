import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { EditProductView } from "@/features/inventory/product-pages";

export const metadata: Metadata = { title: "Edit Product" };

export default function Page({ params }: PageProps<"/inventory/products/[id]/edit">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <EditProductView id={id} />)}</Suspense>;
}
