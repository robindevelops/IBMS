"use client";

import { ThemeProvider as NextThemes } from "next-themes";

/** Light / dark colours, remembered on this computer. Light is the default. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemes attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      {children}
    </NextThemes>
  );
}
