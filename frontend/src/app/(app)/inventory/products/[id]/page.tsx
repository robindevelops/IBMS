import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { ProductDetailView } from "@/features/inventory/product-detail-view";

export const metadata: Metadata = { title: "Product" };

export default function Page({ params }: PageProps<"/inventory/products/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <ProductDetailView id={id} />)}</Suspense>;
}
