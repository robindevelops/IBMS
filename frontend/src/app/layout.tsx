import type { Metadata } from "next";
import { Geist_Mono, Inter, Noto_Naskh_Arabic } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DataProvider } from "@/lib/data/store";
import { SessionProvider } from "@/lib/api/session";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { LanguageProvider } from "@/lib/i18n";
import "./globals.css";

const inter = Inter({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Urdu screens use Naskh: clearer than Nastaliq at small sizes. Printed bills keep their own Nastaliq.
const urdu = Noto_Naskh_Arabic({ variable: "--font-urdu", subsets: ["arabic"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "Ittehad BMS", template: "%s · Ittehad BMS" },
  description: "Ittehad Business Management System — Ittehad Iron & Hardware Store",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning className={`${inter.variable} ${geistMono.variable} ${urdu.variable} h-full antialiased`}>
      <body className="min-h-full">
        <ThemeProvider>
          <LanguageProvider>
            <SessionProvider>
              <DataProvider>
                <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
              </DataProvider>
            </SessionProvider>
          </LanguageProvider>
          <Toaster position="bottom-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
