import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { EditCustomerView } from "@/features/customers/customer-pages";

export const metadata: Metadata = { title: "Edit Customer" };

export default function Page({ params }: PageProps<"/customers/[id]/edit">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <EditCustomerView id={id} />)}</Suspense>;
}
