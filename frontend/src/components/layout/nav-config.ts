import { BookUser, ChartNoAxesCombined, DatabaseBackup, FileText, HandCoins, HandHeart, History, LayoutDashboard, NotebookPen, Tags, UsersRound, type LucideIcon } from "lucide-react";

export interface NavLeaf {
  title: string;
  href: string;
  /** Match child routes too (e.g. /inventory/products/123 highlights Products) */
  matchPrefix?: boolean;
}

export interface NavItem {
  title: string;
  icon: LucideIcon;
  /** Sidebar section heading this item sits under */
  group: string;
  /** Optional permission required to see this item in the sidebar */
  permission?: string;
  href?: string;
  children?: NavLeaf[];
}

/**
 * Only the screens connected to the real record book are in the menu. The sample-data
 * modules (accounts, expenses, reports, sales, purchases, inventory, suppliers, press
 * machines, employees, settings) were taken out of the menu; their code is still in
 * src/features and src/app/(app), so they can be connected and listed again later.
 */
export const NAV: NavItem[] = [
  { title: "Dashboard", group: "Overview", icon: LayoutDashboard, href: "/" },
  {
    title: "Bills",
    group: "Sales & Customers",
    icon: FileText,
    children: [
      { title: "New Bill", href: "/bills/new" },
      { title: "Records", href: "/bills", matchPrefix: true },
    ],
  },
  {
    title: "Customer Khata",
    group: "Sales & Customers",
    icon: BookUser,
    children: [
      { title: "All Customers", href: "/customers", matchPrefix: true },
      { title: "Who Owes Us", href: "/customers/outstanding" },
      { title: "Add Customer", href: "/customers/new" },
    ],
  },
  { title: "Payments Received", group: "Sales & Customers", icon: HandCoins, href: "/sales/payments" },
  { title: "Items & Rates", group: "Items", icon: Tags, href: "/items" },
  {
    title: "Staff Advances & Eidi",
    group: "Staff",
    icon: HandHeart,
    children: [
      { title: "Staff & Balances", href: "/staff" },
      { title: "Transactions & Report", href: "/staff/transactions", matchPrefix: true },
    ],
  },
  { title: "Daily Cash Book", group: "Cash & Money", icon: NotebookPen, href: "/daybook" },
  { title: "Financial Report", group: "Reports", icon: ChartNoAxesCombined, href: "/financial-report" },
  { title: "Staff Logins", group: "System", icon: UsersRound, href: "/users", permission: "users.manage" },
  { title: "Activity Log", group: "System", icon: History, href: "/activity", permission: "audit.view" },
  { title: "Backups", group: "System", icon: DatabaseBackup, href: "/backups", permission: "backups.manage" },
];

/** All leaf links: used for global search and route tests. */
export const NAV_LINKS: Array<{ title: string; href: string; section: string }> = NAV.flatMap((item) =>
  item.href ? [{ title: item.title, href: item.href, section: item.title }] : (item.children ?? []).map((c) => ({ ...c, section: item.title })),
);

/**
 * Picks the single best-matching leaf for a pathname: exact match first, otherwise the
 * longest prefix match among leaves flagged with matchPrefix.
 */
export function activeHref(pathname: string): string | null {
  const exact = NAV_LINKS.find((l) => l.href === pathname);
  if (exact) return exact.href;
  let best: string | null = null;
  for (const item of NAV) {
    for (const leaf of item.children ?? []) {
      if (leaf.matchPrefix && pathname.startsWith(leaf.href + "/") && (!best || leaf.href.length > best.length)) best = leaf.href;
    }
  }
  if (best) return best;
  // Fallback: longest leaf that prefixes the path (e.g. /machines/mch-1 → /machines)
  for (const link of NAV_LINKS) {
    if (link.href !== "/" && pathname.startsWith(link.href + "/") && (!best || link.href.length > best.length)) best = link.href;
  }
  return best;
}
