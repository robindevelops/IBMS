import type { Metadata } from "next";
import { MachinesOverviewView } from "@/features/machines/machines-views";

export const metadata: Metadata = { title: "Press Machines" };

export default function Page() {
  return <MachinesOverviewView />;
}
