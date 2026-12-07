import type { Metadata } from "next";
import { MachineRevenueView } from "@/features/machines/machines-views";

export const metadata: Metadata = { title: "Machine Revenue" };

export default function Page() {
  return <MachineRevenueView />;
}
