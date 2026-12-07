import { AppHeader } from "@/components/layout/app-header";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <AppHeader />
        <main id="main" className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 md:px-6 md:py-7 xl:px-8">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
