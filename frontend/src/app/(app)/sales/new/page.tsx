import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { NewSaleView } from "@/features/sales/new-sale-view";

export const metadata: Metadata = { title: "New Sale" };

/** ?customer=<id> pre-selects the customer (used by "New sale" on a customer profile). */
export default function Page({ searchParams }: PageProps<"/sales/new">) {
  return (
    <Suspense fallback={<LoadingState />}>
      {searchParams.then((sp) => (
        <NewSaleView initialCustomerId={typeof sp.customer === "string" ? sp.customer : undefined} />
      ))}
    </Suspense>
  );
}
