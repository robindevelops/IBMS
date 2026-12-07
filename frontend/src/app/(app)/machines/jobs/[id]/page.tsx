import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { JobDetailView } from "@/features/machines/jobs-views";

export const metadata: Metadata = { title: "Machine Job" };

export default function Page({ params }: PageProps<"/machines/jobs/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <JobDetailView id={id} />)}</Suspense>;
}
