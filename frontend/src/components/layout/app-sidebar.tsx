"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { ChevronRight } from "lucide-react";
import { BrandLockup, BrandMark } from "@/components/brand/brand-mark";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { NAV, activeHref } from "./nav-config";

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
        <Link href="/" className="flex items-center group-data-[collapsible=icon]:justify-center" aria-label="Ittehad — Dashboard">
          <span className="group-data-[collapsible=icon]:hidden">
            <BrandLockup />
          </span>
          <BrandMark className="hidden size-7 group-data-[collapsible=icon]:block" />
        </Link>
      </SidebarHeader>
      <SidebarContent className="py-2">
        {/* usePathname suspends on dynamic routes during prerender; the fallback renders the same menu without highlighting. */}
        <Suspense fallback={<NavMenu pathname={null} />}>
          <NavMenuWithPathname />
        </Suspense>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:hidden">
        <div className="rounded-md bg-sidebar-accent/60 px-3 py-2 text-[11px] leading-snug text-sidebar-foreground/80">
          <span className="font-semibold text-brand-accent">Demo mode.</span> Fictional sample data. Nothing is saved to a server.
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function NavMenuWithPathname() {
  const pathname = usePathname();
  return <NavMenu pathname={pathname} />;
}

function NavMenu({ pathname }: { pathname: string | null }) {
  const { state, setOpen: setSidebarOpen, isMobile, setOpenMobile } = useSidebar();
  const current = pathname ? activeHref(pathname) : null;
  const activeSection = NAV.find((item) => item.href === current || item.children?.some((c) => c.href === current))?.title ?? null;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const closeMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <SidebarGroup className="px-2">
      <SidebarMenu className="gap-0.5">
        {NAV.map((item) => {
          const Icon = item.icon;
          const sectionActive = activeSection === item.title;
          if (!item.children) {
            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton asChild isActive={sectionActive} tooltip={item.title}>
                  <Link href={item.href!} onClick={closeMobile}>
                    <Icon />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          }
          const isOpen = expanded[item.title] ?? sectionActive;
          return (
            <Collapsible
              key={item.title}
              asChild
              open={isOpen}
              onOpenChange={(open) => setExpanded((prev) => ({ ...prev, [item.title]: open }))}
              className="group/collapsible"
            >
              <SidebarMenuItem>
                <CollapsibleTrigger asChild>
                  <SidebarMenuButton
                    tooltip={item.title}
                    isActive={sectionActive && state === "collapsed"}
                    className={sectionActive ? "font-medium text-sidebar-accent-foreground" : undefined}
                    onClick={() => {
                      if (state === "collapsed" && !isMobile) setSidebarOpen(true);
                    }}
                  >
                    <Icon />
                    <span>{item.title}</span>
                    <ChevronRight className="ms-auto transition-transform duration-150 group-data-[state=open]/collapsible:rotate-90 rtl:rotate-180" />
                  </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarMenuSub>
                    {item.children.map((child) => (
                      <SidebarMenuSubItem key={child.href}>
                        <SidebarMenuSubButton asChild isActive={current === child.href}>
                          <Link href={child.href} onClick={closeMobile}>
                            <span>{child.title}</span>
                          </Link>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                </CollapsibleContent>
              </SidebarMenuItem>
            </Collapsible>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}
