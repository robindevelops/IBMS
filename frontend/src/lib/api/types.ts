/** Shapes returned by the IBMS API. Money and quantities are decimal strings. */
export type Money = string;

export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  roles: string[];
  permissions: string[];
}

export type PartyType = "RETAIL" | "WHOLESALE" | "TRAILER_MAKER" | "WORKSHOP" | "CONTRACTOR" | "MACHINE_CLIENT" | "OTHER";

export interface CustomerListItem {
  id: string;
  code: string;
  name: string;
  businessName: string | null;
  city: string | null;
  isActive: boolean;
  phone: string | null;
  balance: Money;
  billed: Money;
  received: Money;
  lastActivity: string | null;
  creditLimit: Money;
  partyType: PartyType;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  businessName: string | null;
  cnic: string | null;
  ntn: string | null;
  address: string | null;
  city: string | null;
  partyType: PartyType;
  isWalkIn: boolean;
  isActive: boolean;
  notes: string | null;
  version: number;
  creditLimit: Money;
  paymentTermsDays: number;
  phone: string | null;
  balance: Money;
  createdAt: string;
}

export interface KhataEntry {
  date: string;
  type: "OPENING" | "SALES_INVOICE" | "PAYMENT" | "SALES_INVOICE_REVERSAL" | "PAYMENT_REVERSAL" | "OPENING_REVERSAL" | "SALES_INVOICE_EDIT" | "SALES_INVOICE_EDIT_OUT";
  sourceId: string;
  documentNumber: string | null;
  description: string | null;
  debit: Money;
  credit: Money;
  balance: Money;
}

export interface Khata {
  customer: Customer;
  summary: { opening: Money; billed: Money; received: Money; balance: Money; billCount: number; openBills: number; pendingOnBills: Money };
  entries: KhataEntry[];
}

export type PaymentState = "PAID" | "PARTIAL" | "PENDING" | "CANCELLED";

export interface BillListItem {
  id: string;
  number: string;
  bookRef: string | null;
  date: string;
  customerId: string;
  customerName: string;
  total: Money;
  paid: Money;
  pending: Money;
  paymentState: PaymentState;
  status: "POSTED" | "CANCELLED" | "DRAFT";
  isWalkIn: boolean;
  /** When the bill was entered (server time) */
  createdAt: string;
}

export interface Bill {
  id: string;
  number: string;
  bookRef: string | null;
  status: "POSTED" | "CANCELLED" | "DRAFT";
  date: string;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  isWalkIn: boolean;
  subtotal: Money;
  discount: Money;
  charges: Money;
  total: Money;
  notes: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  createdAt: string;
  paid: Money;
  pending: Money;
  paymentState: PaymentState;
  lines: Array<{ lineNo: number; productId?: string | null; description: string; qty: string | null; unit: string | null; rate: string | null; amount: Money }>;
  payments: Array<{ paymentId: string; number: string; date: string; status: "POSTED" | "REVERSED"; amount: Money }>;
  /** 1 = never edited */
  revision: number;
  editedAt: string | null;
  history: BillRevision[];
}

export interface BillVersion {
  date: string;
  bookRef: string | null;
  customerName: string;
  notes: string | null;
  subtotal: Money;
  discount: Money;
  charges: Money;
  total: Money;
  lines: Array<{ lineNo: number; description: string; qty: string | null; unit: string | null; rate: string | null; amount: Money }>;
}

export interface BillRevision {
  revision: number;
  reason: string;
  editedAt: string;
  editedBy: string;
  before: BillVersion;
  after: BillVersion;
}

export const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "CHEQUE", "RAAST", "JAZZCASH", "EASYPAISA", "CARD"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  RAAST: "Raast",
  JAZZCASH: "JazzCash",
  EASYPAISA: "EasyPaisa",
  CARD: "Card",
};
/** Which money accounts each method may go into (same rule as the server). */
export const METHOD_ACCOUNT_KINDS: Record<PaymentMethod, MoneyAccount["kind"][]> = {
  CASH: ["CASH"],
  BANK_TRANSFER: ["BANK"],
  CHEQUE: ["BANK"],
  RAAST: ["BANK"],
  CARD: ["BANK"],
  JAZZCASH: ["WALLET", "BANK"],
  EASYPAISA: ["WALLET", "BANK"],
};

export interface PaymentListItem {
  id: string;
  number: string;
  date: string;
  customerId: string;
  customerName: string;
  total: Money;
  status: "POSTED" | "REVERSED";
  methods: PaymentMethod[] | null;
  reference: string | null;
  bills: Array<{ id: string; number: string; amount: Money }>;
  unallocated: Money;
}

export interface Payment {
  id: string;
  number: string;
  date: string;
  customerId: string;
  customerName: string;
  total: Money;
  status: "POSTED" | "REVERSED";
  reference: string | null;
  notes: string | null;
  createdAt: string;
  lines: Array<{ method: PaymentMethod; accountId: string; accountName: string; amount: Money; externalRef: string | null }>;
  allocations: Array<{ billId: string; billNumber: string; billDate: string; amount: Money; allocatedAt: string }>;
  unallocated: Money;
}

export interface MoneyAccount {
  id: string;
  code: string;
  name: string;
  kind: "CASH" | "BANK" | "WALLET";
  isActive: boolean;
  balance: Money;
}

export interface PeriodFigures {
  billed: Money;
  billCount: number;
  revenue: Money;
  received: Money;
}

export interface Dashboard {
  today: string;
  periods: Record<"today" | "month" | "year" | "all", PeriodFigures>;
  monthly: Array<{ month: string; billed: Money; revenue: Money; received: Money }>;
  receivables: { owed: Money; owingCustomers: number; advances: Money; pendingOnBills: Money; pendingBills: number };
  topOwing: Array<{ id: string; code: string; name: string; balance: Money }>;
  latestBills: Array<{ id: string; number: string; bookRef: string | null; date: string; customerName: string; total: Money; pending: Money; paymentState: PaymentState }>;
}

/** An item from the shop's item list. Stock is not tracked; the rate is today's selling rate. */
export interface Product {
  id: string;
  name: string;
  nameUr: string | null;
  size: string | null;
  unit: string;
  /** null until the owner sets it */
  rate: string | null;
  rateUpdatedAt: string | null;
  isActive: boolean;
  version: number;
}

export const productLabel = (p: Pick<Product, "name" | "size">) => (p.size ? `${p.name} ${p.size}` : p.name);

export type RoleCode = "OWNER" | "ADMIN" | "ACCOUNTANT" | "SALES";

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  role: RoleCode | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  activeSessions: number;
}

export interface RoleInfo {
  code: RoleCode;
  name: string;
  permissions: string[];
}

export interface PermissionInfo {
  code: string;
  description: string;
}

export interface AuditEntry {
  id: number;
  at: string;
  userId: string | null;
  userName: string | null;
  username: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
}

export interface AttachmentItem {
  id: string;
  entityType: "sales_invoice" | "payment";
  entityId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  caption: string | null;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
  removedAt: string | null;
  removedByName: string | null;
  removeReason: string | null;
}

export interface BackupCopyResult {
  target: string;
  ok: boolean;
  error?: string;
}

export interface BackupRun {
  id: string;
  trigger: "AUTO" | "MANUAL";
  status: "RUNNING" | "OK" | "FAILED";
  startedAt: string;
  finishedAt: string | null;
  fileName: string | null;
  sizeBytes: number | null;
  sha256: string | null;
  copies: BackupCopyResult[];
  error: string | null;
  requestedByName: string | null;
}

export interface BackupSettings {
  extraDirs: string[];
  keepDays: number;
  scheduleHour: number;
}

export interface BackupStatus {
  healthy: boolean;
  staleHours: number | null;
  lastOk: BackupRun | null;
  lastRun: BackupRun | null;
  localDir: string;
  settings: BackupSettings;
  runs: BackupRun[];
}
