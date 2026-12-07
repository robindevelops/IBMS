import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { NewJobView } from "@/features/machines/jobs-views";

export const metadata: Metadata = { title: "New Machine Job" };

/** ?machine=<id> pre-selects the press (used by "New job" on a machine profile). */
export default function Page({ searchParams }: PageProps<"/machines/jobs/new">) {
  return (
    <Suspense fallback={<LoadingState />}>
      {searchParams.then((sp) => (
        <NewJobView initialMachineId={typeof sp.machine === "string" ? sp.machine : undefined} />
      ))}
    </Suspense>
  );
}
