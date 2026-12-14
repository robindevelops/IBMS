"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/states";
import { tr } from "@/lib/i18n";

/** Error boundary for every app page: the shell stays usable and the user can retry. */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="py-10">
      <ErrorState
        title={tr("This page could not be shown")}
        description={
          <>
            {tr("Something went wrong while preparing this page. No data was changed.")}
            {error.digest && <span className="mt-1 block text-xs">{tr("Reference:")} {tr(error.digest)}</span>}
          </>
        }
        onRetry={retry}
      />
      <div className="mt-3 text-center">
        <Button variant="link" asChild>
          <Link href="/">{tr("Go to dashboard")}</Link>
        </Button>
      </div>
    </div>
  );
}
