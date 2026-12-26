"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { BookUser, FileText, LayoutDashboard, Menu, Plus } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import { useCan } from "@/lib/api/session";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

/**
 * Mobile bottom navigation bar (< 768px). Gives thumb-friendly 1-tap access to the
 * busiest shop POS actions and opens the full navigation drawer for everything else.
 * Completely hidden on tablet & desktop (md:hidden) and in printouts (no-print).
 */
export function MobileBottomNav() {
  return (
    <Suspense fallback={null}>
      <MobileBottomNavInner />
    </Suspense>
  );
}

function MobileBottomNavInner() {
  const pathname = usePathname();
  const { openMobile, setOpenMobile } = useSidebar();
  const canBill = useCan("bills.create");

  const isActive = (href: string, prefix = false) => {
    if (href === "/") return pathname === "/";
    if (prefix) return pathname === href || pathname.startsWith(`${href}/`);
    return pathname === href;
  };

  const itemCls = (active: boolean) =>
    cn(
      "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-medium transition-colors active:scale-95",
      active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
    );

  return (
    <nav
      aria-label={tr("Mobile navigation")}
      className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-card/95 backdrop-blur-md supports-[backdrop-filter]:bg-card/85 md:hidden"
    >
      <div className="mx-auto flex h-16 max-w-lg items-center justify-around gap-1 px-2 pb-[env(safe-area-inset-bottom)]">
        <Link href="/" className={itemCls(isActive("/"))}>
          <LayoutDashboard className={cn("size-5", isActive("/") && "text-primary")} />
          <span className="truncate">{tr("Home")}</span>
        </Link>

        <Link href="/bills" className={itemCls(isActive("/bills", true) && !isActive("/bills/new"))}>
          <FileText className={cn("size-5", isActive("/bills", true) && !isActive("/bills/new") && "text-primary")} />
          <span className="truncate">{tr("Bills")}</span>
        </Link>

        {canBill && (
          <Link
            href="/bills/new"
            className="flex min-w-0 flex-1 flex-col items-center justify-center"
            aria-label={tr("New bill")}
          >
            <span
              className={cn(
                "flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95",
                isActive("/bills/new") && "ring-2 ring-primary/30 ring-offset-2 ring-offset-card",
              )}
            >
              <Plus className="size-5" />
            </span>
          </Link>
        )}

        <Link href="/customers" className={itemCls(isActive("/customers", true))}>
          <BookUser className={cn("size-5", isActive("/customers", true) && "text-primary")} />
          <span className="truncate">{tr("Khata")}</span>
        </Link>

        <button
          type="button"
          onClick={() => setOpenMobile(!openMobile)}
          aria-expanded={openMobile}
          className={itemCls(openMobile)}
        >
          <Menu className="size-5" />
          <span className="truncate">{tr("Menu")}</span>
        </button>
      </div>
    </nav>
  );
}
