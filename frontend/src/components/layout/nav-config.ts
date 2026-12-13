import { BookUser, Boxes, ChartColumn, Cog, FileText, HandCoins, HandHeart, IdCard, Landmark, LayoutDashboard, NotebookPen, PackagePlus, Receipt, Settings, Tags, Truck, Wallet, type LucideIcon } from "lucide-react";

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
  href?: string;
  children?: NavLeaf[];
}

/**
 * Order follows the current phase: the record book (customer khata, bills, money
 * received) and the financial overview come first. Trading modules (sales entry,
 * purchases, stock) are kept, with their data and routes, under "Other modules".
 */
export const NAV: NavItem[] = [
  { title: "Dashboard", group: "Overview", icon: LayoutDashboard, href: "/" },
  {
    title: "Bills",
    group: "Records",
    icon: FileText,
    children: [
      { title: "New Bill", href: "/bills/new" },
      { title: "Records", href: "/bills", matchPrefix: true },
    ],
  },
  {
    title: "Customer Khata",
    group: "Records",
    icon: BookUser,
    children: [
      { title: "All Customers", href: "/customers", matchPrefix: true },
      { title: "Who Owes Us", href: "/customers/outstanding" },
      { title: "Add Customer", href: "/customers/new" },
    ],
  },
  { title: "Day Book", group: "Records", icon: NotebookPen, href: "/daybook" },
  {
    title: "Staff Advances & Eidi",
    group: "Records",
    icon: HandHeart,
    children: [
      { title: "Staff & Balances", href: "/staff" },
      { title: "Transactions & Report", href: "/staff/transactions", matchPrefix: true },
    ],
  },
  { title: "Payments Received", group: "Records", icon: HandCoins, href: "/sales/payments" },
  { title: "Items & Rates", group: "Records", icon: Tags, href: "/items" },
  { title: "Cash & Bank Accounts", group: "Records", icon: Landmark, href: "/money-accounts" },
  {
    title: "Accounts",
    group: "Finance · sample data",
    icon: Landmark,
    children: [
      { title: "Overview", href: "/accounts" },
      { title: "Financial Reports", href: "/accounts/financial-reports" },
      { title: "Receivables", href: "/accounts/receivables" },
      { title: "Cash Accounts", href: "/accounts/cash" },
      { title: "Bank Accounts", href: "/accounts/bank" },
      { title: "Payables", href: "/accounts/payables" },
      { title: "Journal Entries", href: "/accounts/journal", matchPrefix: true },
    ],
  },
  {
    title: "Expenses",
    group: "Finance · sample data",
    icon: Wallet,
    children: [
      { title: "Overview", href: "/expenses" },
      { title: "All Expenses", href: "/expenses/all", matchPrefix: true },
      { title: "Add Expense", href: "/expenses/new" },
      { title: "Categories", href: "/expenses/categories" },
    ],
  },
  { title: "Reports", group: "Finance · sample data", icon: ChartColumn, href: "/reports" },
  {
    title: "Sales",
    group: "Other modules · sample data",
    icon: Receipt,
    children: [
      { title: "Overview", href: "/sales" },
      { title: "New Sale", href: "/sales/new" },
      { title: "All Invoices", href: "/sales/invoices", matchPrefix: true },
      { title: "Sales Returns", href: "/sales/returns", matchPrefix: true },
    ],
  },
  {
    title: "Purchases",
    group: "Other modules · sample data",
    icon: PackagePlus,
    children: [
      { title: "Overview", href: "/purchases" },
      { title: "New Purchase", href: "/purchases/new" },
      { title: "All Purchases", href: "/purchases/bills", matchPrefix: true },
      { title: "Purchase Orders", href: "/purchases/orders", matchPrefix: true },
      { title: "Purchase Returns", href: "/purchases/returns" },
    ],
  },
  {
    title: "Inventory",
    group: "Other modules · sample data",
    icon: Boxes,
    children: [
      { title: "Overview", href: "/inventory" },
      { title: "Products", href: "/inventory/products", matchPrefix: true },
      { title: "Categories", href: "/inventory/categories" },
      { title: "Stock Movements", href: "/inventory/movements" },
      { title: "Stock Adjustments", href: "/inventory/adjustments" },
      { title: "Low Stock", href: "/inventory/low-stock" },
      { title: "Warehouses", href: "/inventory/warehouses" },
      { title: "Stock Valuation", href: "/inventory/valuation" },
    ],
  },
  {
    title: "Suppliers",
    group: "Other modules · sample data",
    icon: Truck,
    children: [
      { title: "All Suppliers", href: "/suppliers", matchPrefix: true },
      { title: "Add Supplier", href: "/suppliers/new" },
      { title: "Outstanding Balances", href: "/suppliers/outstanding" },
    ],
  },
  {
    title: "Press Machines",
    group: "Other modules · sample data",
    icon: Cog,
    children: [
      { title: "Overview", href: "/machines" },
      { title: "Job Orders", href: "/machines/jobs" },
      { title: "New Job", href: "/machines/jobs/new" },
      { title: "Active Jobs", href: "/machines/jobs/active" },
      { title: "Completed Jobs", href: "/machines/jobs/completed" },
      { title: "Maintenance", href: "/machines/maintenance" },
      { title: "Revenue Report", href: "/machines/revenue" },
    ],
  },
  {
    title: "Employees",
    group: "Administration · sample data",
    icon: IdCard,
    children: [
      { title: "Employee List", href: "/employees", matchPrefix: true },
      { title: "Roles", href: "/employees/roles" },
      { title: "Permissions", href: "/employees/permissions" },
    ],
  },
  {
    title: "Settings",
    group: "Administration · sample data",
    icon: Settings,
    children: [
      { title: "Business Profile", href: "/settings" },
      { title: "Invoice Settings", href: "/settings/invoice" },
      { title: "Currency", href: "/settings/currency" },
      { title: "Tax", href: "/settings/tax" },
      { title: "Users", href: "/settings/users" },
      { title: "Roles", href: "/settings/roles" },
      { title: "Notifications", href: "/settings/notifications" },
      { title: "System Preferences", href: "/settings/preferences" },
    ],
  },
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
