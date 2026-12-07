import type { Metadata } from "next";
import { JobsListView } from "@/features/machines/jobs-views";

export const metadata: Metadata = { title: "Job Orders" };

export default function Page() {
  return <JobsListView />;
}
