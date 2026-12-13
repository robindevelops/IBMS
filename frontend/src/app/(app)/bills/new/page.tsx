import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { NewBillView } from "@/features/record-book/bills";

export const metadata: Metadata = { title: "Record a Bill" };

// useSearchParams (preselected customer) needs a Suspense boundary.
export default function Page() {
  return (
    <Suspense fallback={<LoadingState />}>
      <NewBillView />
    </Suspense>
  );
}
