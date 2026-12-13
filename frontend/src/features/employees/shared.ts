import type { PaymentMethod } from "@/lib/api/types";

export type EmployeeTxType = "SALARY_ADVANCE" | "EMERGENCY_LOAN" | "OTHER_ADVANCE" | "EIDI" | "BONUS" | "GIFT" | "OTHER_ASSISTANCE" | "REPAYMENT";
export type EmployeeTxCategory = "RECOVERABLE" | "NON_RECOVERABLE" | "REPAYMENT";

export interface EmployeeTotals {
  advances: string;
  repayments: string;
  outstanding: string;
  eidi: string;
  bonus: string;
  other: string;
}

export interface EmployeeListItem extends EmployeeTotals {
  id: string;
  code: string;
  fullName: string;
  phone: string | null;
  designation: string | null;
  joiningDate: string | null;
  status: "ACTIVE" | "INACTIVE";
  notes: string | null;
  version: number;
  unsigned: number;
  lastActivity: string | null;
}

export interface Employee {
  id: string;
  code: string;
  fullName: string;
  phone: string | null;
  designation: string | null;
  joiningDate: string | null;
  status: "ACTIVE" | "INACTIVE";
  notes: string | null;
  version: number;
  createdAt: string;
  totals: EmployeeTotals;
}

export interface EmployeeTx {
  id: string;
  number: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  date: string;
  type: EmployeeTxType;
  category: EmployeeTxCategory;
  amount: string;
  method: PaymentMethod;
  accountName: string;
  description: string;
  notes: string | null;
  status: "POSTED" | "REVERSED";
  reverseReason: string | null;
  createdAt: string;
  recordedBy: string;
  signed: boolean;
}

export interface EmployeeTxDetail extends Omit<EmployeeTx, "signed"> {
  designation: string | null;
  reversedAt: string | null;
  reversedBy: string | null;
  signature: { id: string; image: string; sha256: string; replaceReason: string | null; createdAt: string; by: string } | null;
  signatureHistory: Array<{ id: string; sha256: string; replaceReason: string | null; createdAt: string; by: string }>;
}

export const TX_LABELS: Record<EmployeeTxType, string> = {
  SALARY_ADVANCE: "Salary advance",
  EMERGENCY_LOAN: "Emergency loan",
  OTHER_ADVANCE: "Other advance",
  EIDI: "Eid Eidi",
  BONUS: "Bonus",
  GIFT: "Gift",
  OTHER_ASSISTANCE: "Other assistance",
  REPAYMENT: "Repayment",
};

export const CATEGORY_OF: Record<EmployeeTxType, EmployeeTxCategory> = {
  SALARY_ADVANCE: "RECOVERABLE",
  EMERGENCY_LOAN: "RECOVERABLE",
  OTHER_ADVANCE: "RECOVERABLE",
  EIDI: "NON_RECOVERABLE",
  BONUS: "NON_RECOVERABLE",
  GIFT: "NON_RECOVERABLE",
  OTHER_ASSISTANCE: "NON_RECOVERABLE",
  REPAYMENT: "REPAYMENT",
};

export const CATEGORY_LABELS: Record<EmployeeTxCategory, string> = {
  RECOVERABLE: "Advance (to be returned)",
  NON_RECOVERABLE: "Gift / Eidi / bonus (not returned)",
  REPAYMENT: "Repayment",
};

/** Colours that keep "owed" and "gift" visibly apart everywhere. */
export const CATEGORY_TONE: Record<EmployeeTxCategory, string> = {
  RECOVERABLE: "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  NON_RECOVERABLE: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  REPAYMENT: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
};

export const TX_TYPES_BY_CATEGORY: Record<EmployeeTxCategory, EmployeeTxType[]> = {
  RECOVERABLE: ["SALARY_ADVANCE", "EMERGENCY_LOAN", "OTHER_ADVANCE"],
  NON_RECOVERABLE: ["EIDI", "BONUS", "GIFT", "OTHER_ASSISTANCE"],
  REPAYMENT: ["REPAYMENT"],
};

/** "2026-12-13 15:11:47.12+05" or ISO → Date */
export function parseTs(ts: string): Date {
  return new Date(ts.includes("T") ? ts : ts.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
}

export function formatDateTime(ts: string): string {
  const d = parseTs(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
}
