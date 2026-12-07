"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/states";

/** Error boundary for every app page: the shell stays usable and the user can retry. */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="py-10">
      <ErrorState
        title="This page could not be shown"
        description={
          <>
            Something went wrong while preparing this page. No data was changed.
            {error.digest && <span className="mt-1 block text-xs">Reference: {error.digest}</span>}
          </>
        }
        onRetry={retry}
      />
      <div className="mt-3 text-center">
        <Button variant="link" asChild>
          <Link href="/">Go to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
