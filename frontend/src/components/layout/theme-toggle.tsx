"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { tr } from "@/lib/i18n";

const noop = () => () => {};

function useDarkMode() {
  const { resolvedTheme, setTheme } = useTheme();
  // The saved theme is only known in the browser; render a neutral icon until then.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const dark = mounted && resolvedTheme === "dark";
  return { dark, toggle: () => setTheme(dark ? "light" : "dark") };
}

/** One tap switches between light and dark. Hidden on the narrowest phones, where the user menu has it. */
export function ThemeToggle() {
  const { dark, toggle } = useDarkMode();
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="outline" size="icon" className="hidden size-10 shrink-0 rounded-full sm:inline-flex" aria-label={tr(label)} onClick={toggle}>
          {dark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{tr(label)}</TooltipContent>
    </Tooltip>
  );
}

/** The same switch as a menu item, for phones. */
export function ThemeMenuItem() {
  const { dark, toggle } = useDarkMode();
  return (
    <DropdownMenuItem className="sm:hidden" onSelect={toggle}>
      {dark ? <Sun /> : <Moon />}
      {tr(dark ? "Light mode" : "Dark mode")}
    </DropdownMenuItem>
  );
}
