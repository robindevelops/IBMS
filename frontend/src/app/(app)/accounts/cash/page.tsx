import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/shared/states";
import { CashAccountsView } from "@/features/accounts/accounts-views";

export const metadata: Metadata = { title: "Cash Accounts" };

/** ?account=<id> pre-selects the account. */
export default function Page({ searchParams }: PageProps<"/accounts/cash">) {
  return (
    <Suspense fallback={<LoadingState />}>
      {searchParams.then((sp) => (
        <CashAccountsView initialAccountId={typeof sp.account === "string" ? sp.account : undefined} />
      ))}
    </Suspense>
  );
}
