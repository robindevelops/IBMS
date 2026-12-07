import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { JournalEntryView } from "@/features/accounts/journal-view";

export const metadata: Metadata = { title: "Journal Entry" };

export default function Page({ params }: PageProps<"/accounts/journal/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <JournalEntryView id={id} />)}</Suspense>;
}
