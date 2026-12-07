import type { Metadata } from "next";
import { CompletedJobsView } from "@/features/machines/jobs-views";

export const metadata: Metadata = { title: "Completed Jobs" };

export default function Page() {
  return <CompletedJobsView />;
}
