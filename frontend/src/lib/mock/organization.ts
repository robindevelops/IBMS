/**
 * FICTIONAL DEMO DATA — customers, suppliers, staff and figures below are invented
 * for the frontend demo and do not describe real people or businesses.
 */
import type {
  BusinessSettings,
  Customer,
  Employee,
  ExpenseCategory,
  LedgerAccount,
  Machine,
  MoneyAccount,
  PartyType,
  Role,
  Supplier,
} from "@/types/domain";
import { ALL_PERMISSIONS } from "@/lib/permissions";

const OPENING = "2026-06-01";

const customerSeed: Array<[string, string, PartyType, string, number, number]> = [
  // name, business, type, city, credit limit, opening balance
  ["Walk-in Customer", "Counter sales", "RETAIL", "—", 0, 0],
  ["Ahmad Raza", "Raza Trailer Works", "TRAILER_MAKER", "Lahore", 900_000, 245_000],
  ["Imtiaz Hussain", "Shaheen Body Builders", "TRAILER_MAKER", "Lahore", 1_200_000, 410_500],
  ["Kamran Akhtar", "Akhtar Container Services", "TRAILER_MAKER", "Sheikhupura", 800_000, 132_000],
  ["Naveed Iqbal", "Iqbal Goods Carriers", "WHOLESALE", "Faisalabad", 600_000, 88_400],
  ["Tariq Mehmood", "Mehmood Steel Fabricators", "WORKSHOP", "Lahore", 500_000, 64_000],
  ["Sajid Ali", "Ali Engineering Works", "WORKSHOP", "Kasur", 350_000, 0],
  ["Rizwan Ahmed", "Rizwan Body Makers", "TRAILER_MAKER", "Gujranwala", 700_000, 198_000],
  ["Usman Ghani", "Ghani Roadlines", "WHOLESALE", "Lahore", 450_000, 0],
  ["Faisal Nadeem", "Nadeem Shuttering Store", "CONTRACTOR", "Lahore", 300_000, 21_500],
  ["Zubair Khan", "Khan Gate & Grill", "WORKSHOP", "Lahore", 200_000, 0],
  ["Asif Javed", "Javed Trailer Repair", "WORKSHOP", "Sheikhupura", 250_000, 37_800],
  ["Hamid Saeed", "Saeed Builders", "CONTRACTOR", "Lahore", 400_000, 0],
  ["Waqas Anwar", "Anwar Metal Press Works", "MACHINE_CLIENT", "Lahore", 300_000, 15_000],
  ["Shahid Latif", "Latif Auto Body", "WORKSHOP", "Kasur", 200_000, 0],
  ["Nasir Mehmood", "Pak Tanker Fabricators", "TRAILER_MAKER", "Faisalabad", 1_000_000, 302_000],
  ["Adnan Shafiq", "Shafiq Cold Storage Bodies", "TRAILER_MAKER", "Lahore", 650_000, 0],
  ["Bilal Aslam", "Aslam Steel Furniture", "WORKSHOP", "Lahore", 150_000, 9_200],
  ["Khurram Shahzad", "Shahzad Agro Equipment", "MACHINE_CLIENT", "Okara", 350_000, 0],
  ["Irfan Ullah", "Irfan Sheet Bending", "MACHINE_CLIENT", "Lahore", 250_000, 22_000],
  ["Mudassar Hanif", "Hanif Trolley Works", "WORKSHOP", "Sheikhupura", 300_000, 0],
  ["Qasim Riaz", "Riaz Logistics Fleet", "WHOLESALE", "Lahore", 500_000, 71_000],
  ["Junaid Akram", "Akram Panel Makers", "MACHINE_CLIENT", "Lahore", 200_000, 0],
  ["Sohail Abbas", "Abbas Roof Structures", "CONTRACTOR", "Kasur", 250_000, 0],
  ["Rashid Mehmood", "Al-Madina Body Works", "TRAILER_MAKER", "Gujranwala", 750_000, 156_000],
  ["Ehsan Qadir", "Qadir Fabrication", "WORKSHOP", "Lahore", 200_000, 0],
  ["Aamir Sohail", "Sohail Ducting", "MACHINE_CLIENT", "Lahore", 150_000, 0],
  ["Mohsin Raza", "Raza Truck Art & Body", "WORKSHOP", "Lahore", 150_000, 0],
  ["Tahir Nawaz", "Nawaz Water Tanks", "WORKSHOP", "Sheikhupura", 200_000, 0],
  ["Yasir Hameed", "Hameed Construction", "CONTRACTOR", "Lahore", 300_000, 48_000],
];

function phone(i: number, base = 300) {
  return `0${base + (i % 7)}-555${String(1000 + i * 37).slice(-4)}`;
}

export const CUSTOMERS: Customer[] = customerSeed.map(([name, businessName, type, city, creditLimit, openingBalance], i) => ({
  id: i === 0 ? "cus-walkin" : `cus-${i}`,
  code: i === 0 ? "CUS-0000" : `CUS-${String(i).padStart(4, "0")}`,
  name,
  businessName,
  phone: i === 0 ? "" : phone(i),
  altPhone: "",
  city,
  address: i === 0 ? "" : `Demo address ${i}, ${city}`,
  type,
  cnic: "",
  ntn: "",
  creditLimit,
  paymentTermsDays: i === 0 ? 0 : type === "TRAILER_MAKER" ? 30 : 15,
  openingBalance,
  openingDate: OPENING,
  notes: i === 0 ? "System customer for cash sales. Balance should always be zero." : "",
  status: i === 22 ? "ON_HOLD" : "ACTIVE",
  isWalkIn: i === 0,
}));

const supplierSeed: Array<[string, string, string, number]> = [
  ["Al-Rehman Coil Traders", "Badami Bagh, Lahore", "Lahore", 620_000],
  ["Shah Jee Sheet Centre", "Steel Market, Lahore", "Lahore", 285_000],
  ["Madina Steel Corporation", "Industrial Area, Faisalabad", "Faisalabad", 940_000],
  ["New Punjab Trailer Parts", "GT Road, Gujranwala", "Gujranwala", 210_000],
  ["Sialkot Auto Hardware", "Small Industries, Sialkot", "Sialkot", 96_000],
  ["Ghani Suspension House", "Bilal Gunj, Lahore", "Lahore", 133_000],
  ["Faisal Lights & Electricals", "Hall Road, Lahore", "Lahore", 41_000],
  ["Hamza Pipes & Sections", "Kot Lakhpat, Lahore", "Lahore", 360_000],
  ["Rawalpindi Fasteners Co.", "Saddar, Rawalpindi", "Rawalpindi", 58_000],
  ["Noor Paint Depot", "Shah Alam Market, Lahore", "Lahore", 0],
];

export const SUPPLIERS: Supplier[] = supplierSeed.map(([businessName, address, city, openingBalance], i) => ({
  id: `sup-${i + 1}`,
  code: `SUP-${String(i + 1).padStart(4, "0")}`,
  name: businessName.split(" ")[0] + " (contact)",
  businessName,
  phone: phone(i + 40, 321),
  city,
  address,
  ntn: "",
  strn: "",
  bankName: i % 2 === 0 ? "Meezan Bank" : "HBL",
  bankAccount: `PK00 DEMO 0000 ${String(4100 + i * 13).padStart(4, "0")}`,
  paymentTermsDays: i < 3 ? 30 : 15,
  openingBalance,
  openingDate: OPENING,
  notes: "",
  status: "ACTIVE",
}));

export const MONEY_ACCOUNTS: MoneyAccount[] = [
  { id: "acc-cash", code: "1100", name: "Cash in Hand — Main Counter", kind: "CASH", bankName: "", accountNumber: "", openingBalance: 185_000 },
  { id: "acc-petty", code: "1110", name: "Petty Cash", kind: "CASH", bankName: "", accountNumber: "", openingBalance: 25_000 },
  { id: "acc-bank-1", code: "1201", name: "Meezan Bank — Current A/C", kind: "BANK", bankName: "Meezan Bank", accountNumber: "•••• 4471 (demo)", openingBalance: 1_450_000 },
  { id: "acc-bank-2", code: "1202", name: "HBL — Current A/C", kind: "BANK", bankName: "HBL", accountNumber: "•••• 9036 (demo)", openingBalance: 620_000 },
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: "exc-electricity", name: "Electricity", accountCode: "6100", description: "Shop and machine electricity bills" },
  { id: "exc-rent", name: "Rent", accountCode: "6110", description: "Shop and godown rent" },
  { id: "exc-salaries", name: "Salaries & Wages", accountCode: "6120", description: "Monthly staff salaries and daily wages" },
  { id: "exc-fuel", name: "Fuel", accountCode: "6130", description: "Vehicle and generator fuel" },
  { id: "exc-transport", name: "Transportation", accountCode: "6140", description: "Delivery and loading charges paid" },
  { id: "exc-maintenance", name: "Machine Maintenance", accountCode: "6150", description: "Press machine servicing and parts" },
  { id: "exc-repairs", name: "Repairs", accountCode: "6160", description: "Shop and equipment repairs" },
  { id: "exc-bank", name: "Bank Charges", accountCode: "6170", description: "Bank fees and cheque charges" },
  { id: "exc-telephone", name: "Telephone & Internet", accountCode: "6180", description: "Mobile packages and internet" },
  { id: "exc-misc", name: "Miscellaneous", accountCode: "6190", description: "Small expenses not covered elsewhere" },
];

export const MACHINES: Machine[] = [
  { id: "mch-1", code: "PRESS-1", name: "Press 1 — Hydraulic Press", type: "Hydraulic press", capacity: "200 ton", location: "Machine shed, bay 1", acquiredOn: "2019-03-15", status: "ACTIVE", defaultPricingModel: "PER_HOUR", defaultRate: 3500, availableHoursPerDay: 10, notes: "Used mainly for forming trailer chassis parts." },
  { id: "mch-2", code: "PRESS-2", name: "Press 2 — Press Brake", type: "Hydraulic press brake", capacity: "100 ton × 10 ft", location: "Machine shed, bay 2", acquiredOn: "2021-08-01", status: "ACTIVE", defaultPricingModel: "PER_PIECE", defaultRate: 120, availableHoursPerDay: 10, notes: "Sheet bending, charged per bend/piece." },
  { id: "mch-3", code: "PRESS-3", name: "Press 3 — Power Press", type: "Mechanical power press", capacity: "60 ton", location: "Machine shed, bay 3", acquiredOn: "2017-11-20", status: "UNDER_MAINTENANCE", defaultPricingModel: "PER_DAY", defaultRate: 16000, availableHoursPerDay: 9, notes: "Rented by the day for punching work. Clutch overhaul in progress." },
];

export const LEDGER_ACCOUNTS: LedgerAccount[] = [
  { code: "1100", name: "Cash in Hand — Main Counter", type: "ASSET", group: "Cash & Bank" },
  { code: "1110", name: "Petty Cash", type: "ASSET", group: "Cash & Bank" },
  { code: "1201", name: "Meezan Bank — Current A/C", type: "ASSET", group: "Cash & Bank" },
  { code: "1202", name: "HBL — Current A/C", type: "ASSET", group: "Cash & Bank" },
  { code: "1300", name: "Accounts Receivable (Customers)", type: "ASSET", group: "Receivables" },
  { code: "1310", name: "Cheques in Hand", type: "ASSET", group: "Receivables" },
  { code: "1400", name: "Inventory", type: "ASSET", group: "Inventory" },
  { code: "1600", name: "Machinery — Press Machines", type: "ASSET", group: "Fixed Assets" },
  { code: "2100", name: "Accounts Payable (Suppliers)", type: "LIABILITY", group: "Payables" },
  { code: "2200", name: "Customer Advances", type: "LIABILITY", group: "Payables" },
  { code: "2300", name: "Sales Tax Payable", type: "LIABILITY", group: "Taxes" },
  { code: "3100", name: "Owner Capital", type: "EQUITY", group: "Equity" },
  { code: "3200", name: "Owner Drawings", type: "EQUITY", group: "Equity" },
  { code: "3900", name: "Opening Balance Equity", type: "EQUITY", group: "Equity" },
  { code: "4100", name: "Sales — Iron Sheets & Plates", type: "INCOME", group: "Sales" },
  { code: "4110", name: "Sales — Trailer Body Parts", type: "INCOME", group: "Sales" },
  { code: "4120", name: "Sales — Sections & Hardware", type: "INCOME", group: "Sales" },
  { code: "4190", name: "Sales Returns & Discounts", type: "INCOME", group: "Sales" },
  { code: "4201", name: "Machine Service Income — Press 1", type: "INCOME", group: "Machine Income" },
  { code: "4202", name: "Machine Service Income — Press 2", type: "INCOME", group: "Machine Income" },
  { code: "4203", name: "Machine Service Income — Press 3", type: "INCOME", group: "Machine Income" },
  { code: "4300", name: "Other Income (loading, cutting)", type: "INCOME", group: "Other Income" },
  { code: "4400", name: "Scrap Sales", type: "INCOME", group: "Other Income" },
  { code: "5100", name: "Cost of Goods Sold", type: "EXPENSE", group: "Cost of Sales" },
  { code: "5200", name: "Inventory Shrinkage / Damage", type: "EXPENSE", group: "Cost of Sales" },
  { code: "5300", name: "Stock Count Variance", type: "EXPENSE", group: "Cost of Sales" },
  { code: "6100", name: "Electricity", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6110", name: "Rent", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6120", name: "Salaries & Wages", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6130", name: "Fuel", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6140", name: "Transportation", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6150", name: "Machine Maintenance", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6160", name: "Repairs", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6170", name: "Bank Charges", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6180", name: "Telephone & Internet", type: "EXPENSE", group: "Operating Expenses" },
  { code: "6190", name: "Miscellaneous", type: "EXPENSE", group: "Operating Expenses" },
];

const SALES_PERMS = ["sales.view", "sales.create", "sales.return", "customers.view", "customers.manage", "customers.receive_payment", "inventory.view", "machines.view", "machines.jobs", "reports.operational"];

export const ROLES: Role[] = [
  { id: "role-owner", code: "OWNER", name: "Owner", description: "Full visibility and final approval on sensitive actions.", permissions: [...ALL_PERMISSIONS], isSystem: true },
  { id: "role-admin", code: "ADMIN", name: "Administrator", description: "Runs daily operations and manages users (except the Owner role).", permissions: ALL_PERMISSIONS.filter((p) => !["accounts.lock_period", "accounts.journal"].includes(p)), isSystem: true },
  { id: "role-accountant", code: "ACCOUNTANT", name: "Accountant", description: "Payments, expenses, journals and financial reports.", permissions: ["sales.view", "customers.view", "customers.receive_payment", "purchases.view", "purchases.create", "purchases.pay", "accounts.view", "expenses.create", "accounts.journal", "accounts.lock_period", "inventory.view", "inventory.view_cost", "reports.operational", "reports.financial", "reports.export", "machines.view"], isSystem: true },
  { id: "role-sales", code: "SALES", name: "Sales Employee", description: "Counter billing and customer payments. Cannot see cost or profit.", permissions: SALES_PERMS, isSystem: true },
  { id: "role-inventory", code: "INVENTORY", name: "Inventory Manager", description: "Products, purchases receiving and stock adjustment requests.", permissions: ["inventory.view", "inventory.manage_products", "inventory.adjust", "purchases.view", "purchases.create", "reports.operational"], isSystem: true },
  { id: "role-machine", code: "MACHINE_OP", name: "Machine Operator", description: "Starts, updates and completes press machine jobs.", permissions: ["machines.view", "machines.jobs", "machines.maintenance"], isSystem: true },
];

const employeeSeed: Array<[string, string, Employee["department"], number, string | null, string | null]> = [
  // name, designation, department, salary, username, roleId
  ["Owner (demo)", "Owner / Director", "MANAGEMENT", 0, "owner", "role-owner"],
  ["Muhammad Imran", "Shop Manager", "MANAGEMENT", 95_000, "imran", "role-admin"],
  ["Abdul Rehman", "Accountant", "ACCOUNTS", 85_000, "rehman", "role-accountant"],
  ["Zeeshan Ali", "Senior Salesman", "SALES", 55_000, "zeeshan", "role-sales"],
  ["Haroon Rasheed", "Salesman", "SALES", 45_000, "haroon", "role-sales"],
  ["Shoaib Akhtar", "Store Keeper", "INVENTORY", 48_000, "shoaib", "role-inventory"],
  ["Ghulam Mustafa", "Press Operator", "MACHINES", 52_000, "mustafa", "role-machine"],
  ["Allah Ditta", "Press Operator", "MACHINES", 50_000, "ditta", "role-machine"],
  ["Riaz Ahmed", "Helper / Loader", "GENERAL", 32_000, null, null],
  ["Nadeem Abbas", "Helper / Loader", "GENERAL", 32_000, null, null],
  ["Saleem Khan", "Driver", "GENERAL", 38_000, null, null],
  ["Arshad Mehmood", "Security Guard", "GENERAL", 30_000, null, null],
];

export const EMPLOYEES: Employee[] = employeeSeed.map(([name, designation, department, salary, username, roleId], i) => ({
  id: `emp-${i + 1}`,
  code: `EMP-${String(i + 1).padStart(3, "0")}`,
  name,
  designation,
  department,
  phone: phone(i + 80, 333),
  cnic: "",
  joinDate: ["2016-04-01", "2017-01-10", "2019-07-01", "2018-03-15", "2022-02-01", "2020-09-12", "2019-03-20", "2021-08-05", "2023-01-02", "2023-06-15", "2021-11-01", "2024-02-01"][i],
  monthlySalary: salary,
  status: i === 9 ? "ON_LEAVE" : "ACTIVE",
  userAccount: username && roleId ? { username, roleId, lastLogin: i < 6 ? "2026-12-07" : "2026-12-05", twoFactor: i < 3 } : null,
}));

export const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: "Ittehad Iron & Hardware Store",
  tagline: "Iron sheets · Trailer body parts · Press machine services",
  address: "Address to be configured",
  city: "Lahore",
  phones: "0300-0000000",
  email: "",
  ntn: "",
  strn: "",
  invoicePrefix: "SI",
  invoiceFooter: "Thank you for your business.",
  invoiceTerms: "Goods once sold will be returned only with the original invoice within 7 days, in resaleable condition.",
  showPreviousBalance: true,
  defaultPrintFormat: "A4",
  currencySymbol: "Rs",
  numberGrouping: "INTERNATIONAL",
  decimalPlaces: 2,
  timezone: "Asia/Karachi",
  dateFormat: "DD-MM-YYYY",
  salesTaxRegistered: false,
  defaultTaxRate: 0,
  pricesIncludeTax: false,
  fiscalYearStartMonth: 7,
  weeklyOffDay: 0,
  allowNegativeStock: false,
  lowStockAlerts: true,
  chequeDueAlerts: true,
  approvalAlerts: true,
  dailySummary: false,
  language: "en",
};
