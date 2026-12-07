import type { Metadata } from "next";
import { ActiveJobsView } from "@/features/machines/jobs-views";

export const metadata: Metadata = { title: "Active Jobs" };

export default function Page() {
  return <ActiveJobsView />;
}
