import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { InvoiceDetailView } from "@/features/sales/invoice-detail-view";

export const metadata: Metadata = { title: "Invoice" };

export default function Page({ params }: PageProps<"/sales/invoices/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <InvoiceDetailView id={id} />)}</Suspense>;
}
