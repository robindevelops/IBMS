"use client";

import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { setLanguage, useLanguage } from "@/lib/i18n";

/**
 * Switches the screens between English and Urdu. Each button is labelled in the
 * language it switches to, so it can be found whichever language is showing.
 */
export function LanguageToggle({ className }: { className?: string }) {
  const lang = useLanguage();
  const toUrdu = lang === "en";
  return (
    <Button
      variant="outline"
      className={cn("hidden h-10 shrink-0 gap-1.5 rounded-full px-3 sm:inline-flex", className)}
      onClick={() => setLanguage(toUrdu ? "ur" : "en")}
      aria-label={toUrdu ? "اردو میں دیکھیں (Switch to Urdu)" : "Switch to English"}
      title={toUrdu ? "اردو میں دیکھیں" : "Switch to English"}
    >
      <Languages className="size-4" />
      <span lang={toUrdu ? "ur" : "en"} className={toUrdu ? "font-urdu text-[15px] leading-none" : "text-sm"}>{toUrdu ? "اردو" : "English"}</span>
    </Button>
  );
}

/** The same switch inside the user menu (always there, and the only one on small phones). */
export function LanguageMenuItem() {
  const lang = useLanguage();
  const toUrdu = lang === "en";
  return (
    <DropdownMenuItem onSelect={() => setLanguage(toUrdu ? "ur" : "en")}>
      <Languages />
      <span lang={toUrdu ? "ur" : "en"} className={toUrdu ? "font-urdu" : undefined}>{toUrdu ? "اردو" : "English"}</span>
    </DropdownMenuItem>
  );
}
