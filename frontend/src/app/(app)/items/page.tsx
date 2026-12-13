import type { Metadata } from "next";
import { ItemsView } from "@/features/record-book/items";

export const metadata: Metadata = { title: "Items & Rates" };

export default function Page() {
  return <ItemsView />;
}
