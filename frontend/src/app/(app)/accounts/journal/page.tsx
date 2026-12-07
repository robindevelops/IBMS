import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { JournalView } from "@/features/accounts/journal-view";

export const metadata: Metadata = { title: "Journal Entries" };

/** ?account=<id> pre-selects a ledger account (shows its ledger). */
export default function Page({ searchParams }: PageProps<"/accounts/journal">) {
  return (
    <Suspense fallback={<LoadingState />}>
      {searchParams.then((sp) => (
        <JournalView initialAccount={typeof sp.account === "string" ? sp.account : undefined} />
      ))}
    </Suspense>
  );
}
