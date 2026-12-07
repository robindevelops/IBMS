import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { NewPurchaseView } from "@/features/purchases/new-purchase-view";

export const metadata: Metadata = { title: "New Purchase" };

/** ?supplier=<id> pre-selects the supplier; ?po=<id> receives goods against a purchase order. */
export default function Page({ searchParams }: PageProps<"/purchases/new">) {
  return (
    <Suspense fallback={<LoadingState />}>
      {searchParams.then((sp) => (
        <NewPurchaseView initialSupplierId={typeof sp.supplier === "string" ? sp.supplier : undefined} purchaseOrderId={typeof sp.po === "string" ? sp.po : undefined} />
      ))}
    </Suspense>
  );
}
