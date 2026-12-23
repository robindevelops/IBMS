import type { Metadata } from "next";
import { BackupsView } from "@/features/record-book/backups";

export const metadata: Metadata = { title: "Database Backups" };

export default function Page() {
  return <BackupsView />;
}
