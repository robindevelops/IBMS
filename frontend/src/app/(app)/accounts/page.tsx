import type { Metadata } from "next";
import { AccountsOverviewView } from "@/features/accounts/accounts-views";

export const metadata: Metadata = { title: "Accounts" };

export default function Page() {
  return <AccountsOverviewView />;
}
