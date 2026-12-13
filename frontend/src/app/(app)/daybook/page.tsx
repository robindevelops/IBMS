import type { Metadata } from "next";
import { DayBookView } from "@/features/record-book/daybook";

export const metadata: Metadata = { title: "Day Book" };

export default function Page() {
  return <DayBookView />;
}
