import type { Metadata } from "next";
import { DashboardView } from "@/features/record-book/dashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return <DashboardView />;
}
