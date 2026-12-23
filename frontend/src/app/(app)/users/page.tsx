import type { Metadata } from "next";
import { UsersView } from "@/features/record-book/users";

export const metadata: Metadata = { title: "Staff Logins" };

export default function Page() {
  return <UsersView />;
}
