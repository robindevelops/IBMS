import { Banknote, BookOpen, Boxes, ChartLine, Cog, FileSpreadsheet, HandCoins, Receipt, Scale, ShoppingCart, Truck, Warehouse, type LucideIcon } from "lucide-react";

export interface ReportDef {
  slug: string;
  title: string;
  description: string;
  group: "Sales" | "Purchases & stock" | "Finance" | "Parties" | "Machines";
  icon: LucideIcon;
  /** Planned reports are listed so the scope is visible, but are not built yet. */
  planned?: string;
}

export const REPORTS: ReportDef[] = [
  { slug: "sales", title: "Sales Register", description: "Invoices with totals, profit and what is still unpaid — by invoice, day, customer, salesperson or product.", group: "Sales", icon: Receipt },
  { slug: "sales-returns", title: "Sales Returns", description: "Goods returned by customers, with reasons and value.", group: "Sales", icon: FileSpreadsheet },
  { slug: "purchases", title: "Purchase Register", description: "Supplier bills by bill, supplier or product, with freight and what is unpaid.", group: "Purchases & stock", icon: ShoppingCart },
  { slug: "inventory", title: "Stock & Valuation", description: "Stock on hand by product and warehouse at average cost, with low-stock status.", group: "Purchases & stock", icon: Boxes },
  { slug: "stock-movement", title: "Stock Movement Summary", description: "Opening, received, sold, returned, adjusted and closing quantity per product.", group: "Purchases & stock", icon: Warehouse },
  { slug: "profit-loss", title: "Monthly Profit & Loss", description: "Revenue, cost of goods, expenses and net profit month by month.", group: "Finance", icon: Scale },
  { slug: "cash-book", title: "Cash Book", description: "Daily opening cash, money in, money out and closing cash.", group: "Finance", icon: Banknote },
  { slug: "expenses", title: "Expenses by Category", description: "Each expense category month by month.", group: "Finance", icon: BookOpen },
  { slug: "customer-balances", title: "Customer Balances (Ageing)", description: "Receivables per customer split into 0–30, 31–60, 61–90 and 90+ days.", group: "Parties", icon: HandCoins },
  { slug: "supplier-balances", title: "Supplier Balances (Ageing)", description: "Payables per supplier by age.", group: "Parties", icon: Truck },
  { slug: "machines", title: "Machine Jobs Summary", description: "Jobs, hours and charges per press and per customer.", group: "Machines", icon: Cog },
  { slug: "sales-tax", title: "Sales Tax Summary", description: "Output tax by period for returns.", group: "Finance", icon: ChartLine, planned: "Needs the business's actual FBR / Punjab registration and filing rules to be confirmed first. Not implemented; the system makes no compliance claim." },
];

export const BUILT_REPORT_SLUGS = REPORTS.filter((r) => !r.planned).map((r) => r.slug);

export function reportBySlug(slug: string): ReportDef | undefined {
  return REPORTS.find((r) => r.slug === slug);
}
