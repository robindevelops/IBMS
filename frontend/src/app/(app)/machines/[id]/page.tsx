import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { MachineDetailView } from "@/features/machines/machines-views";

export const metadata: Metadata = { title: "Machine" };

export default function Page({ params }: PageProps<"/machines/[id]">) {
  return <Suspense fallback={<LoadingState />}>{params.then(({ id }) => <MachineDetailView id={id} />)}</Suspense>;
}
