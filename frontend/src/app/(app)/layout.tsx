import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { SampleDataBanner } from "@/components/layout/sample-data-banner";
import { SessionGate } from "@/features/auth/session-gate";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SessionGate>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0 bg-background">
          <AppHeader />
          <main id="main" className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-3 py-4 pb-24 sm:px-4 md:px-6 md:py-6 md:pb-8 xl:px-8">
            <SampleDataBanner />
            {children}
          </main>
          <MobileBottomNav />
        </SidebarInset>
      </SidebarProvider>
    </SessionGate>
  );
}
