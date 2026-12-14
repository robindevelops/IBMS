import type { Metadata } from "next";
import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted">
        <FileQuestion className="size-6 text-muted-foreground" />
      </div>
      <h1 className="text-lg font-semibold">{tr("Page not found")}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{tr("The address may be mistyped, or the page has not been built yet in this phase.")}</p>
      <Button asChild>
        <Link href="/">{tr("Back to dashboard")}</Link>
      </Button>
    </main>
  );
}
