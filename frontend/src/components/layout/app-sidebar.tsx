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
  SidebarGroup,
  SidebarGroupLabel,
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
import { cn } from "@/lib/utils";
import { NAV, activeHref } from "./nav-config";
import { useSession } from "@/lib/api/session";
import { tr, useLanguage } from "@/lib/i18n";

/** Top-level row: roomy, soft-tinted pill when it's the current page (as in the reference designs). */
const TOP_ITEM =
  "h-10 rounded-xl px-3 text-[13.5px] font-medium text-sidebar-foreground transition-colors duration-150 hover:bg-sidebar-accent/70 hover:text-foreground [&>svg]:size-[18px]! [&>svg]:text-muted-foreground hover:[&>svg]:text-foreground data-active:bg-sidebar-accent data-active:font-semibold data-active:text-sidebar-accent-foreground data-active:shadow-xs data-active:ring-1 data-active:ring-sidebar-border data-active:[&>svg]:text-sidebar-accent-foreground";

/** Sub-page row: indented under its parent, tinted pill when active. */
const SUB_ITEM =
  "h-9 rounded-lg px-3 text-[13px] text-sidebar-foreground/85 transition-colors duration-150 hover:bg-sidebar-accent/70 hover:text-foreground data-active:bg-sidebar-accent data-active:font-semibold data-active:text-sidebar-accent-foreground data-active:shadow-xs data-active:ring-1 data-active:ring-sidebar-border";

export function AppSidebar() {
  // Urdu reads right to left, so the menu sits on the right.
  const side = useLanguage() === "ur" ? "right" : "left";
  return (
    <Sidebar collapsible="icon" side={side}>
      <SidebarHeader className="min-h-16 justify-center px-3 py-3 group-data-[collapsible=icon]:px-2">
        <Link href="/" className="flex items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-[collapsible=icon]:justify-center" aria-label={tr("Ittehad — Dashboard")}>
          <span className="w-full transition-opacity hover:opacity-90 group-data-[collapsible=icon]:hidden">
            <BrandLockup framed />
          </span>
          <BrandMark className="hidden size-7 group-data-[collapsible=icon]:block" />
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-0 py-2">
        {/* usePathname suspends on dynamic routes during prerender; the fallback renders the same menu without highlighting. */}
        <Suspense fallback={<NavMenu pathname={null} />}>
          <NavMenuWithPathname />
        </Suspense>
      </SidebarContent>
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

  const { session } = useSession();
  const perms = session.status === "signed-in" ? session.user.permissions : [];

  const groups: Array<{ label: string; items: typeof NAV }> = [];
  for (const item of NAV) {
    if (item.permission && !perms.includes(item.permission)) continue;
    const last = groups[groups.length - 1];
    if (last && last.label === item.group) last.items.push(item);
    else groups.push({ label: item.group, items: [item] });
  }

  return groups.map((group) => (
    <SidebarGroup key={group.label} className="px-3 py-1.5">
      <SidebarGroupLabel className="h-7 px-3 text-[12px] font-medium text-foreground/70">{tr(group.label)}</SidebarGroupLabel>
      <SidebarMenu className="gap-0.5">
        {group.items.map((item) => {
          const Icon = item.icon;
          const sectionActive = activeSection === item.title;
          if (!item.children) {
            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton asChild isActive={sectionActive} tooltip={tr(item.title)} className={TOP_ITEM}>
                  <Link href={item.href!} onClick={closeMobile}>
                    <Icon />
                    <span>{tr(item.title)}</span>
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
                    tooltip={tr(item.title)}
                    isActive={sectionActive && state === "collapsed"}
                    className={cn(TOP_ITEM, sectionActive && "font-semibold text-foreground [&>svg:first-child]:text-primary")}
                    onClick={() => {
                      if (state === "collapsed" && !isMobile) setSidebarOpen(true);
                    }}
                  >
                    <Icon />
                    <span>{tr(item.title)}</span>
                    <ChevronRight className="ms-auto size-3.5! opacity-50 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90 rtl:rotate-180" />
                  </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarMenuSub className="mx-0 mt-0.5 mb-1.5 translate-x-0 gap-0.5 border-s-0 ps-[34px] pe-0">
                    {item.children.map((child) => (
                      <SidebarMenuSubItem key={child.href}>
                        <SidebarMenuSubButton asChild isActive={current === child.href} className={SUB_ITEM}>
                          <Link href={child.href} onClick={closeMobile}>
                            <span>{tr(child.title)}</span>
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
  ));
}
