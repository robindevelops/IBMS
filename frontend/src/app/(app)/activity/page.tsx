import type { Metadata } from "next";
import { ActivityLogView } from "@/features/record-book/users";

export const metadata: Metadata = { title: "Activity Log" };

export default function Page() {
  return <ActivityLogView />;
}
