import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { BankAccountsView } from "@/features/accounts/accounts-views";

export const metadata: Metadata = { title: "Bank Accounts" };

/** ?account=<id> pre-selects the account. */
export default function Page({ searchParams }: PageProps<"/accounts/bank">) {
  return (
    <Suspense fallback={<LoadingState />}>
      {searchParams.then((sp) => (
        <BankAccountsView initialAccountId={typeof sp.account === "string" ? sp.account : undefined} />
      ))}
    </Suspense>
  );
}
