/**
 * Domain types for the IBMS frontend.
 *
 * These mirror the entities in database/01-database-design.md, simplified for the
 * frontend-only phase. When the backend exists, these types will be generated from
 * (or validated against) the shared Zod schemas in packages/shared.
 *
 * Conventions:
 * - Business dates are ISO strings "YYYY-MM-DD" (a day, not an instant).
 * - Money values are numbers in PKR rounded to 2 decimals by the domain helpers.
 *   The real backend uses exact decimals (NUMERIC / decimal.js); see the architecture doc.
 */

export type ISODate = string;

export type UnitCode = "SHEET" | "PCS" | "KG" | "TON" | "FT" | "M" | "SET" | "BUNDLE";

export interface Unit {
  code: UnitCode;
  name: string;
  dimension: "COUNT" | "MASS" | "LENGTH";
}

export interface Category {
  id: string;
  name: string;
  parentId: string | null;
  description: string;
  /** Income account sales of this category post to */
  salesAccountCode: string;
  /** Which physical attributes the product form shows for this category. */
  attributes: Array<"thickness" | "width" | "length" | "weight" | "material" | "gauge">;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  kind: "SHOP" | "GODOWN" | "DAMAGED" | "MACHINE_AREA";
  address: string;
  isActive: boolean;
}

export type ProductKind = "STOCK" | "SERVICE";

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  categoryId: string;
  brand: string;
  description: string;
  material: string;
  /** Thickness in millimetres (sheets) */
  thicknessMm: number | null;
  gauge: string;
  /** Width in feet */
  widthFt: number | null;
  /** Length in feet */
  lengthFt: number | null;
  /** Nominal weight in kg per stock unit; actual weight may differ per movement */
  weightKgPerUnit: number | null;
  stockUnit: UnitCode;
  /** Dual-quantity tracking: stock is known in the stock unit and in kg */
  tracksWeight: boolean;
  /** Is the selling price per stock unit or per kg? (open question Q2.1) */
  priceBasis: "UNIT" | "KG";
  purchasePrice: number;
  sellingPrice: number;
  /** Moving weighted-average cost per stock unit */
  avgCost: number;
  minStock: number;
  defaultWarehouseId: string;
  supplierId: string | null;
  kind: ProductKind;
  /** For SERVICE products that bill press machine work */
  machineId?: string;
  isActive: boolean;
}

export type PartyType =
  | "RETAIL"
  | "WHOLESALE"
  | "TRAILER_MAKER"
  | "WORKSHOP"
  | "MACHINE_CLIENT"
  | "CONTRACTOR";

export interface Customer {
  id: string;
  code: string;
  name: string;
  businessName: string;
  phone: string;
  altPhone: string;
  city: string;
  address: string;
  type: PartyType;
  cnic: string;
  ntn: string;
  creditLimit: number;
  paymentTermsDays: number;
  openingBalance: number;
  openingDate: ISODate;
  notes: string;
  status: "ACTIVE" | "ON_HOLD" | "INACTIVE";
  isWalkIn: boolean;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  businessName: string;
  phone: string;
  city: string;
  address: string;
  ntn: string;
  strn: string;
  bankName: string;
  bankAccount: string;
  paymentTermsDays: number;
  openingBalance: number;
  openingDate: ISODate;
  notes: string;
  status: "ACTIVE" | "INACTIVE";
}

export type PaymentMethod =
  | "CASH"
  | "BANK_TRANSFER"
  | "CHEQUE"
  | "RAAST"
  | "JAZZCASH"
  | "EASYPAISA";

export type DocumentStatus = "DRAFT" | "POSTED" | "CANCELLED";

export interface SalesInvoiceLine {
  id: string;
  productId: string;
  description: string;
  qty: number;
  /** Stock unit of the product (qty is always in this unit) */
  unit: UnitCode;
  /** Actual or nominal weight in kg (for weight-tracked products) */
  weightKg: number | null;
  /** Whether unitPrice is per stock unit or per kg of weight */
  priceBasis: "UNIT" | "KG";
  unitPrice: number;
  /** Discount for this line in PKR */
  discount: number;
  taxRate: number;
  /** Cost per stock unit recorded at posting (COGS) */
  unitCost: number;
}

export interface SalesInvoice {
  id: string;
  number: string;
  date: ISODate;
  customerId: string;
  /** Snapshot of customer name at time of sale */
  customerName: string;
  warehouseId: string;
  salespersonId: string;
  lines: SalesInvoiceLine[];
  invoiceDiscount: number;
  charges: number;
  notes: string;
  status: DocumentStatus;
  kind: "GOODS" | "MACHINE_SERVICE";
  /** True for records created in this browser session (mock) */
  createdInSession?: boolean;
  cancelReason?: string;
}

export interface SalesReturnLine {
  productId: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
}

export interface SalesReturn {
  id: string;
  number: string;
  date: ISODate;
  invoiceId: string;
  customerId: string;
  lines: SalesReturnLine[];
  reason: string;
  settlement: "KHATA_CREDIT" | "CASH_REFUND";
  createdInSession?: boolean;
}

export interface PurchaseLine {
  id: string;
  productId: string;
  qty: number;
  weightKg: number | null;
  priceBasis: "UNIT" | "KG";
  unitPrice: number;
  discount: number;
}

export interface PurchaseInvoice {
  id: string;
  number: string;
  supplierBillNo: string;
  date: ISODate;
  supplierId: string;
  warehouseId: string;
  lines: PurchaseLine[];
  freight: number;
  notes: string;
  status: DocumentStatus;
  createdInSession?: boolean;
  cancelReason?: string;
}

export interface PurchaseOrder {
  id: string;
  number: string;
  date: ISODate;
  expectedDate: ISODate;
  supplierId: string;
  lines: Array<{ productId: string; qty: number; unitPrice: number }>;
  status: "DRAFT" | "SENT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CLOSED";
  notes: string;
}

export interface PurchaseReturn {
  id: string;
  number: string;
  date: ISODate;
  purchaseId: string;
  supplierId: string;
  lines: Array<{ productId: string; qty: number; unitPrice: number }>;
  reason: string;
  createdInSession?: boolean;
}

export interface Payment {
  id: string;
  number: string;
  date: ISODate;
  direction: "RECEIPT" | "DISBURSEMENT";
  partyType: "CUSTOMER" | "SUPPLIER";
  partyId: string;
  amount: number;
  method: PaymentMethod;
  accountId: string;
  reference: string;
  /** Invoice or purchase this payment was taken against, if any */
  documentId: string | null;
  notes: string;
  createdInSession?: boolean;
}

export interface MoneyAccount {
  id: string;
  code: string;
  name: string;
  kind: "CASH" | "BANK";
  bankName: string;
  accountNumber: string;
  openingBalance: number;
}

/** Money moved between the business's own cash/bank accounts (e.g. depositing cash). */
export interface AccountTransfer {
  id: string;
  number: string;
  date: ISODate;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  reference: string;
  notes: string;
  createdInSession?: boolean;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  accountCode: string;
  description: string;
}

export interface Expense {
  id: string;
  number: string;
  date: ISODate;
  categoryId: string;
  amount: number;
  method: PaymentMethod;
  accountId: string;
  description: string;
  machineId: string | null;
  recordedBy: string;
  hasReceipt: boolean;
  createdInSession?: boolean;
}

export type MovementType =
  | "OPENING"
  | "PURCHASE"
  | "SALE"
  | "SALE_RETURN"
  | "PURCHASE_RETURN"
  | "ADJUSTMENT"
  | "CANCELLATION"
  | "MACHINE_USE";

export interface StockMovement {
  id: string;
  date: ISODate;
  productId: string;
  warehouseId: string;
  type: MovementType;
  /** Signed quantity in stock unit */
  qty: number;
  /** Signed weight in kg, for weight-tracked products */
  weightKg: number | null;
  unitCost: number;
  sourceType: string;
  sourceId: string;
  sourceNumber: string;
  note: string;
}

export type AdjustmentReason = "DAMAGE" | "WASTAGE" | "COUNT" | "FOUND" | "THEFT" | "OTHER";

export interface StockAdjustment {
  id: string;
  number: string;
  date: ISODate;
  warehouseId: string;
  reason: AdjustmentReason;
  lines: Array<{ productId: string; qty: number; weightKg: number | null }>;
  notes: string;
  status: "PENDING_APPROVAL" | "POSTED" | "REJECTED";
  requestedBy: string;
  createdInSession?: boolean;
}

export type PricingModel = "PER_HOUR" | "PER_DAY" | "PER_PIECE" | "PER_KG" | "PER_TON" | "FIXED";

export interface Machine {
  id: string;
  code: string;
  name: string;
  type: string;
  capacity: string;
  location: string;
  acquiredOn: ISODate;
  status: "ACTIVE" | "UNDER_MAINTENANCE" | "IDLE";
  defaultPricingModel: PricingModel;
  defaultRate: number;
  /** Hours the machine is available per working day, for utilization */
  availableHoursPerDay: number;
  notes: string;
}

export type JobStatus = "NEW" | "IN_PROGRESS" | "COMPLETED" | "INVOICED" | "CANCELLED";

export interface MachineJob {
  id: string;
  number: string;
  machineId: string;
  customerId: string;
  description: string;
  materialOwner: "CUSTOMER" | "ITTEHAD";
  materialDetails: string;
  pricingModel: PricingModel;
  rate: number;
  quantity: number;
  /** Hours actually used (for utilization; also the billing quantity for PER_HOUR) */
  hours: number;
  startDate: ISODate;
  completedDate: ISODate | null;
  status: JobStatus;
  operatorId: string | null;
  invoiceId: string | null;
  notes?: string;
  cancelReason?: string;
  createdInSession?: boolean;
}

export interface MachineMaintenance {
  id: string;
  number: string;
  machineId: string;
  date: ISODate;
  kind: "PREVENTIVE" | "BREAKDOWN";
  description: string;
  downtimeHours: number;
  partsCost: number;
  labourCost: number;
  performedBy: string;
  status: "SCHEDULED" | "COMPLETED";
  createdInSession?: boolean;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
  createdInSession?: boolean;
}

export interface Employee {
  id: string;
  code: string;
  name: string;
  designation: string;
  department: "SALES" | "INVENTORY" | "ACCOUNTS" | "MACHINES" | "MANAGEMENT" | "GENERAL";
  phone: string;
  cnic: string;
  joinDate: ISODate;
  monthlySalary: number;
  status: "ACTIVE" | "ON_LEAVE" | "LEFT";
  userAccount: { username: string; roleId: string; lastLogin: string | null; twoFactor: boolean } | null;
  createdInSession?: boolean;
}

export interface JournalLine {
  accountCode: string;
  debit: number;
  credit: number;
  partyId?: string;
}

export interface JournalEntry {
  id: string;
  number: string;
  date: ISODate;
  sourceType: string;
  sourceId: string;
  sourceNumber: string;
  memo: string;
  lines: JournalLine[];
}

export interface LedgerAccount {
  code: string;
  name: string;
  type: "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
  group: string;
}

export interface BusinessSettings {
  businessName: string;
  tagline: string;
  address: string;
  city: string;
  phones: string;
  email: string;
  ntn: string;
  strn: string;
  invoicePrefix: string;
  invoiceFooter: string;
  invoiceTerms: string;
  showPreviousBalance: boolean;
  defaultPrintFormat: "A4" | "THERMAL_80";
  currencySymbol: string;
  numberGrouping: "INTERNATIONAL" | "LAKH";
  decimalPlaces: number;
  timezone: string;
  dateFormat: "DD-MM-YYYY" | "YYYY-MM-DD";
  salesTaxRegistered: boolean;
  defaultTaxRate: number;
  pricesIncludeTax: boolean;
  fiscalYearStartMonth: number;
  /** Day the business is closed each week (0 = Sunday … 6 = Saturday); used for machine utilization */
  weeklyOffDay: number;
  allowNegativeStock: boolean;
  lowStockAlerts: boolean;
  chequeDueAlerts: boolean;
  approvalAlerts: boolean;
  dailySummary: boolean;
  language: "en" | "ur";
}
