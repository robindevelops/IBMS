import type { Metadata } from "next";
import { MaintenanceView } from "@/features/machines/machines-views";

export const metadata: Metadata = { title: "Maintenance" };

export default function Page() {
  return <MaintenanceView />;
}
