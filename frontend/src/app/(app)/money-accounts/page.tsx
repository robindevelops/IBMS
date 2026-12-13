import type { Metadata } from "next";
import { MoneyAccountsView } from "@/features/record-book/money-accounts";

export const metadata: Metadata = { title: "Cash & Bank Accounts" };

export default function Page() {
  return <MoneyAccountsView />;
}
