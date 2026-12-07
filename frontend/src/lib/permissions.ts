/**
 * Permission catalog. Mirrors the server-side permission strings planned in
 * documentation/04-security-plan.md. In this frontend phase permissions are display
 * data only. The backend will enforce them on every request (deny by default).
 */
export interface PermissionDef {
  code: string;
  label: string;
  sensitive?: boolean;
}

export interface PermissionGroup {
  module: string;
  permissions: PermissionDef[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    module: "Sales",
    permissions: [
      { code: "sales.view", label: "View invoices" },
      { code: "sales.create", label: "Create and post invoices" },
      { code: "sales.discount_override", label: "Discount above own limit", sensitive: true },
      { code: "sales.return", label: "Process sales returns" },
      { code: "sales.cancel", label: "Cancel posted invoices", sensitive: true },
    ],
  },
  {
    module: "Customers",
    permissions: [
      { code: "customers.view", label: "View customers and khata" },
      { code: "customers.manage", label: "Create and edit customers" },
      { code: "customers.receive_payment", label: "Receive payments" },
      { code: "customers.credit_limit", label: "Change credit limits", sensitive: true },
    ],
  },
  {
    module: "Inventory",
    permissions: [
      { code: "inventory.view", label: "View products and stock" },
      { code: "inventory.manage_products", label: "Create and edit products" },
      { code: "inventory.view_cost", label: "View cost prices", sensitive: true },
      { code: "inventory.change_price", label: "Change selling prices", sensitive: true },
      { code: "inventory.adjust", label: "Request stock adjustments" },
      { code: "inventory.approve_adjustment", label: "Approve stock adjustments", sensitive: true },
    ],
  },
  {
    module: "Purchases & Suppliers",
    permissions: [
      { code: "purchases.view", label: "View purchases and suppliers" },
      { code: "purchases.create", label: "Record purchase bills" },
      { code: "purchases.pay", label: "Pay suppliers", sensitive: true },
    ],
  },
  {
    module: "Accounts & Expenses",
    permissions: [
      { code: "accounts.view", label: "View cash, bank and journals" },
      { code: "expenses.create", label: "Record expenses" },
      { code: "accounts.journal", label: "Manual journal vouchers", sensitive: true },
      { code: "accounts.lock_period", label: "Lock accounting periods", sensitive: true },
    ],
  },
  {
    module: "Press Machines",
    permissions: [
      { code: "machines.view", label: "View machines and jobs" },
      { code: "machines.jobs", label: "Create and update jobs" },
      { code: "machines.invoice", label: "Invoice completed jobs" },
      { code: "machines.maintenance", label: "Record maintenance" },
    ],
  },
  {
    module: "Reports",
    permissions: [
      { code: "reports.operational", label: "Sales, stock and machine reports" },
      { code: "reports.financial", label: "Profit, P&L and financial reports", sensitive: true },
      { code: "reports.export", label: "Export reports" },
    ],
  },
  {
    module: "Administration",
    permissions: [
      { code: "admin.users", label: "Manage users and roles", sensitive: true },
      { code: "admin.settings", label: "Change business settings", sensitive: true },
      { code: "admin.audit", label: "View audit log" },
      { code: "admin.approvals", label: "Approve requests", sensitive: true },
    ],
  },
];

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.code));
