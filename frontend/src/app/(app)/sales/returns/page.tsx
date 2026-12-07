import type { Metadata } from "next";
import { SalesReturnsView } from "@/features/sales/returns-view";

export const metadata: Metadata = { title: "Sales Returns" };

export default function Page() {
  return <SalesReturnsView />;
}
