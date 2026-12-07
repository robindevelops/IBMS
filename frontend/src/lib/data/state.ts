import type {
  AccountTransfer,
  BusinessSettings,
  Category,
  Customer,
  Employee,
  Expense,
  ExpenseCategory,
  ISODate,
  LedgerAccount,
  Machine,
  MachineJob,
  MachineMaintenance,
  MoneyAccount,
  Payment,
  Product,
  PurchaseInvoice,
  PurchaseOrder,
  PurchaseReturn,
  Role,
  SalesInvoice,
  SalesReturn,
  StockAdjustment,
  Supplier,
  Unit,
  Warehouse,
} from "@/types/domain";

export interface OpeningStock {
  productId: string;
  warehouseId: string;
  qty: number;
  weightKg: number | null;
  unitCost: number;
  date: ISODate;
}

/**
 * Everything the frontend knows. In this phase it lives in browser memory
 * (see store.tsx). When the backend is connected, each collection is fetched
 * from the API instead; the derived calculations move to the server.
 */
export interface DataState {
  settings: BusinessSettings;
  units: Unit[];
  categories: Category[];
  warehouses: Warehouse[];
  products: Product[];
  openingStock: OpeningStock[];
  customers: Customer[];
  suppliers: Supplier[];
  salesInvoices: SalesInvoice[];
  salesReturns: SalesReturn[];
  purchases: PurchaseInvoice[];
  purchaseOrders: PurchaseOrder[];
  purchaseReturns: PurchaseReturn[];
  payments: Payment[];
  moneyAccounts: MoneyAccount[];
  transfers: AccountTransfer[];
  expenseCategories: ExpenseCategory[];
  expenses: Expense[];
  adjustments: StockAdjustment[];
  machines: Machine[];
  machineJobs: MachineJob[];
  maintenance: MachineMaintenance[];
  employees: Employee[];
  roles: Role[];
  ledgerAccounts: LedgerAccount[];
}
