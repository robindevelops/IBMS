/** Shapes returned by GET /api/reports/financial/*. Amounts are decimal strings ("1234.50"). */

export interface Range {
  from: string;
  to: string;
}

export interface FlowFigures {
  revenue: string;
  sales: string;
  otherIncome: string;
  discounts: string;
  billed: string;
  collected: string;
  expenses: string;
  operatingExpenses: string;
  staffBenefits: string;
  ownerDrawings: string;
  advancesGiven: string;
  advancesRepaid: string;
  billCount: number;
  billValue: string;
  averageBill: string | null;
  surplusBeforeCost: string;
  surplusMargin: number | null;
  collectionRate: number | null;
}

export interface SnapshotFigures {
  asOf: string;
  cash: string;
  bank: string;
  wallet: string;
  money: string;
  receivable: string;
  customerAdvances: string;
  owingCustomers: number;
  employeeAdvances: string;
}

export interface Kpi {
  current: string;
  previous: string;
  change: number | null;
}

export interface Insight {
  id: string;
  tone: "good" | "bad" | "warning" | "neutral";
  title: string;
  detail: string;
}

export interface DataGap {
  id: string;
  title: string;
  detail: string;
  affects: string[];
}

export interface Overview {
  range: Range;
  previous: Range;
  today: string;
  firstRecord: string | null;
  current: FlowFigures;
  prior: FlowFigures;
  kpis: {
    revenue: Kpi;
    expenses: Kpi;
    surplusBeforeCost: Kpi;
    collected: Kpi;
    billed: Kpi;
    billCount: { current: number; previous: number; change: number | null };
    averageBill: Kpi;
    receivable: Kpi;
    customerAdvances: Kpi;
    cashInHand: Kpi;
    moneyTotal: Kpi;
    employeeAdvances: Kpi;
    ownerDrawings: Kpi;
  };
  unavailable: { grossProfit: string; netProfit: string; directCosts: string };
  start: SnapshotFigures;
  end: SnapshotFigures;
  trend: Array<{ month: string; revenue: string; collected: string; expenses: string; surplusBeforeCost: string; receivable: string }>;
  insights: Insight[];
  dataGaps: DataGap[];
}

export interface MonthRow extends FlowFigures {
  month: string;
  from: string;
  to: string;
  complete: boolean;
  receivableAtEnd: string;
  cashAtEnd: string;
  moneyAtEnd: string;
  revenueGrowth: number | null;
  expensesByHead: Array<{ code: string; name: string; amount: string }>;
}

export interface Monthly {
  range: Range;
  today: string;
  months: MonthRow[];
  best: { month: string; revenue: string } | null;
  worst: { month: string; revenue: string } | null;
  rankedOn: string;
  firstRecord: string | null;
  totals: FlowFigures;
}

export interface YearRow extends FlowFigures {
  year: number;
  toDate: string | null;
  receivableAtEnd: string;
  moneyAtEnd: string;
  revenueGrowth: number | null;
  surplusGrowth: number | null;
  collectedGrowth: number | null;
  bestMonth: { month: string; revenue: string } | null;
  worstMonth: { month: string; revenue: string } | null;
  months: Array<{ month: string; revenue: string; expenses: string; collected: string; future: boolean }>;
}

export interface Yearly {
  today: string;
  firstRecord: string | null;
  years: YearRow[];
}

export interface Revenue {
  range: Range;
  previous: Range;
  composition: { sales: string; otherIncome: string; discounts: string; revenue: string; previousRevenue: string; change: number | null };
  reconciliation: { itemLines: string; salesAccount: string; difference: string };
  byItem: Array<{
    item: string;
    listed: boolean;
    amount: string;
    previous: string;
    change: number | null;
    share: number | null;
    lines: number;
    bills: number;
    sizes: Array<{ size: string | null; amount: string; qty: string | null; unit: string | null }>;
  }>;
  typedShare: number | null;
  topTyped: Array<{ description: string; amount: string; lines: number }>;
  byCustomerType: Array<{ type: string; label: string; amount: string; previous: string; change: number | null; share: number | null }>;
  byCustomer: Array<{ id: string; code: string; name: string; isWalkIn: boolean; type: string; billed: string; share: number | null; bills: number }>;
  largeBills: {
    rule: string;
    count: number;
    billCount: number;
    value: string;
    share: number | null;
    threshold: string | null;
    bills: Array<{ id: string; number: string; date: string; customer: string; customerId: string; total: string; outstanding: string; state: string }>;
  };
}

export interface CustomerRow {
  id: string;
  code: string;
  name: string;
  type: string;
  isWalkIn: boolean;
  billed: string;
  collected: string;
  balanceStart: string;
  balanceEnd: string;
  balanceChange: string;
  bills: number;
  partialBills: number;
  unpaidBills: number;
  payments: number;
  lastPayment: string | null;
  oldestPendingBill: string | null;
  shareOfBilled: number | null;
}

export interface Customers {
  range: Range;
  today: string;
  totals: { billed: string; collected: string; receivableStart: string; receivableEnd: string; advancesEnd: string; owingCustomers: number; activeCustomers: number; pendingOnBills: string };
  customers: CustomerRow[];
  partialPayers: Array<CustomerRow & { partialShare: number | null }>;
  aging: Array<{ bucket: string; amount: string; bills: number }>;
  overdue: { customersWithTerms: number; amount: string; bills: number; customers: number };
  trend: Array<{ month: string; receivable: string; billed: string; collected: string }>;
}

export interface CustomerDetail {
  customer: { id: string; code: string; name: string; type: string; isWalkIn: boolean; phone: string | null };
  range: Range;
  trend: Array<{ month: string; billed: string; collected: string; balance: string }>;
  payments: Array<{ id: string; number: string; date: string; amount: string; methods: string | null; allocated: string }>;
  bills: Array<{ id: string; number: string; date: string; total: string; paid: string; outstanding: string; state: string }>;
}

export interface Expenses {
  range: Range;
  previous: Range;
  totals: { expenses: string; previous: string; change: number | null; operating: string; staffBenefits: string; revenue: string; expenseToRevenue: number | null };
  notExpenses: { ownerDrawings: string; employeeAdvancesGiven: string; employeeAdvancesRepaid: string };
  heads: Array<{ code: string; name: string; group: string; amount: string; previous: string; change: number | null; share: number | null }>;
  trend: Array<Record<string, string>>;
  headNames: Record<string, string>;
  unusual: Array<{ code: string; name: string; reason: string; amount: string; compareWith: string }>;
  notTracked: Array<{ name: string; detail: string }>;
}

export interface CashFlow {
  range: Range;
  scope: "all" | "cash";
  granularity: "day" | "week" | "month" | "year";
  opening: string;
  inflow: string;
  outflow: string;
  net: string;
  closing: string;
  checkDifference: string;
  movedBetweenOwnAccounts: string;
  categories: Array<{ id: string; label: string; direction: "in" | "out"; amount: string }>;
  series: Array<{ key: string; from: string; to: string; opening: string; inflow: string; outflow: string; net: string; closing: string }>;
  versusProfit: { revenue: string; expenses: string; surplusBeforeCost: string; netCashMovement: string; receivableChange: string };
}

export interface Staff {
  range: Range;
  totals: { advancesGiven: string; advancesRepaid: string; benefits: string; outstandingStart: string; outstandingEnd: string; salaries: string | null };
  byType: Array<{ type: string; label: string; amount: string }>;
  employees: Array<{ id: string; code: string; name: string; designation: string | null; status: string; advancesGiven: string; repaid: string; eidi: string; otherBenefits: string; outstanding: string; lastRepayment: string | null }>;
  history: Array<{ id: string; number: string; date: string; employee: string; employee_id: string; type: string; label: string; amount: string; method: string }>;
}
