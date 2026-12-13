import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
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
        <main id="main" className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 md:px-6 md:py-7 xl:px-8">
          <SampleDataBanner />
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
    </SessionGate>
  );
}
