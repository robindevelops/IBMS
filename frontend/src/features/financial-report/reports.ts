import { api } from "@/lib/api/client";
import { rs } from "@/lib/api/money";
import { bucketLabel, dayName, monthName, rangeLabel, rangeQuery } from "./period";
import type { CashFlow, Customers, Expenses, Monthly, Overview, Range, Revenue, Staff, Yearly } from "./types";
import { monthlyRange } from "./sections/periods";
import { defaultGranularity } from "./sections/money";
import type { Cell, Sheet } from "./xlsx";

/**
 * Printable / downloadable reports. Each report is built once as a document model
 * (headline figures, tables, notes, an optional chart) from the same API figures the
 * screens use; the Excel file and the PDF (print) page are both drawn from that model,
 * so they always match each other and the screen.
 */

const BILL_STATE: Record<string, string> = { PAID: "Paid", PARTIAL: "Partially paid", UNPAID: "Unpaid", ADVANCE: "Paid in advance", OVERPAID: "Overpaid" };

export const REPORTS = [
  { id: "monthly", label: "Monthly financial report" },
  { id: "annual", label: "Annual financial report" },
  { id: "revenue", label: "Revenue report" },
  { id: "pnl", label: "Profit and loss report" },
  { id: "cashflow", label: "Cash flow report" },
  { id: "outstanding", label: "Customer outstanding report" },
  { id: "expenses", label: "Expense report" },
  { id: "staff", label: "Employee financial report" },
] as const;
export type ReportId = (typeof REPORTS)[number]["id"];

export interface ReportTable extends Sheet {
  /** Shown above the table in the PDF */
  heading: string;
}

export interface ReportChart {
  data: Array<Record<string, string | number>>;
  xKey: string;
  series: Array<{ key: string; label: string; type?: "bar" | "line" }>;
}

export interface ReportDoc {
  id: ReportId;
  title: string;
  period: string;
  generated: string;
  figures: Array<[string, number | string]>;
  tables: ReportTable[];
  notes: string[];
  chart?: ReportChart;
}

const n = (v: string | null | undefined) => rs(v ?? "0");
const pctCell = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}%`);

async function get<T>(path: string): Promise<T> {
  return api<T>(path);
}

const COST_NOTE = "Gross profit and net profit are not shown: the cost of the goods sold (purchases) is not recorded. “Surplus before cost of goods” is revenue less recorded expenses and is not profit.";

export async function buildReport(id: ReportId, range: Range, opts: { canSeeStaff: boolean }): Promise<ReportDoc> {
  const period = rangeLabel(range);
  const generated = new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  const q = rangeQuery(range);
  const base = { id, period, generated, notes: [] as string[] };

  switch (id) {
    case "monthly":
    case "pnl": {
      const mr = monthlyRange(range);
      const [o, m, e] = await Promise.all([get<Overview>(`/reports/financial/overview?${q}`), get<Monthly>(`/reports/financial/monthly?${rangeQuery(mr)}`), get<Expenses>(`/reports/financial/expenses?${q}`)]);
      const c = o.current;
      const statement: Cell[][] = [
        ["Line", "Amount (Rs)", "Note"],
        ["Items sold", n(c.sales), ""],
        ["Charges (delivery, cutting, loading)", n(c.otherIncome), ""],
        ["Less: discounts given", -n(c.discounts), ""],
        ["Total revenue", n(c.revenue), ""],
        ["Direct costs (cost of goods sold)", "Not recorded", o.unavailable.directCosts],
        ["Gross profit", "Not available", o.unavailable.grossProfit],
        ...e.heads.filter((h) => n(h.amount) !== 0).map((h) => [`Less: ${h.name}`, -n(h.amount), h.group] as Cell[]),
        ["Staff salaries", "Not recorded", "Salaries are not recorded in the app."],
        ["Surplus before cost of goods", n(c.surplusBeforeCost), "Revenue less recorded expenses. Not profit."],
        ["Net profit", "Not available", o.unavailable.netProfit],
      ];
      const months: Cell[][] = [
        ["Month", "Revenue", "Growth %", "Expenses", "Surplus before cost", "Collected", "Owed at month end", "Bills", "Average bill"],
        ...m.months.map((x) => [monthName(x.month, true), n(x.revenue), x.revenueGrowth ?? "", n(x.expenses), n(x.surplusBeforeCost), n(x.collected), n(x.receivableAtEnd), x.billCount, x.averageBill ? n(x.averageBill) : ""] as Cell[]),
      ];
      const doc: ReportDoc = {
        ...base,
        title: id === "pnl" ? "Profit and loss report" : "Monthly financial report",
        figures: [
          ["Revenue", n(c.revenue)],
          ["Cash collected", n(c.collected)],
          ["Expenses", n(c.expenses)],
          ["Surplus before cost of goods", n(c.surplusBeforeCost)],
          ["Customers owe (period end)", n(o.end.receivable)],
          ["Cash in hand (period end)", n(o.end.cash)],
          ["Bills", String(c.billCount)],
          ["Revenue change vs previous period", pctCell(o.kpis.revenue.change)],
        ],
        tables: [
          { name: "Profit and loss", heading: `Profit and loss · ${period}`, rows: statement, moneyCols: [1] },
          { name: "Months", heading: "Month by month", rows: months, moneyCols: [1, 3, 4, 5, 6, 8] },
          ...(id === "monthly" ? [{ name: "Insights", heading: "What needs attention", rows: [["Finding", "Detail"], ...o.insights.map((i) => [i.title, i.detail] as Cell[])] }] : []),
        ],
        notes: [COST_NOTE, ...o.dataGaps.map((g) => `${g.title}: ${g.detail}`)],
        chart: {
          data: m.months.map((x) => ({ month: monthName(x.month), revenue: n(x.revenue), expenses: n(x.expenses), collected: n(x.collected) })),
          xKey: "month",
          series: [
            { key: "revenue", label: "Revenue" },
            { key: "collected", label: "Collected" },
            { key: "expenses", label: "Expenses" },
          ],
        },
      };
      return doc;
    }
    case "annual": {
      const y = await get<Yearly>("/reports/financial/yearly");
      const rows: Cell[][] = [
        ["Year", "Revenue", "Revenue growth %", "Expenses", "Surplus before cost", "Surplus growth %", "Collected", "Owed at year end", "Bills", "Best month", "Weakest month"],
        ...y.years.map((r) => [r.toDate ? `${r.year} (to ${dayName(r.toDate)})` : r.year, n(r.revenue), r.revenueGrowth ?? "", n(r.expenses), n(r.surplusBeforeCost), r.surplusGrowth ?? "", n(r.collected), n(r.receivableAtEnd), r.billCount, r.bestMonth ? monthName(r.bestMonth.month, true) : "", r.worstMonth ? monthName(r.worstMonth.month, true) : ""] as Cell[]),
      ];
      const monthRows: Cell[][] = [["Month", ...y.years.map((r) => String(r.year))], ...Array.from({ length: 12 }, (_, i) => [monthName(`2000-${String(i + 1).padStart(2, "0")}`).slice(0, 3), ...y.years.map((r) => (r.months[i]!.future ? "" : n(r.months[i]!.revenue)))] as Cell[])];
      const last = y.years.at(-1);
      return {
        ...base,
        period: y.years.length ? `${y.years[0]!.year} – ${last!.year}` : period,
        title: "Annual financial report",
        figures: last
          ? [
              [`Revenue ${last.year}`, n(last.revenue)],
              [`Collected ${last.year}`, n(last.collected)],
              [`Expenses ${last.year}`, n(last.expenses)],
              [`Revenue growth ${last.year}`, pctCell(last.revenueGrowth)],
              ["Customers owe now", n(last.receivableAtEnd)],
              [`Bills ${last.year}`, String(last.billCount)],
            ]
          : [],
        tables: [
          { name: "Years", heading: "Years side by side", rows, moneyCols: [1, 3, 4, 6, 7] },
          { name: "Revenue by month", heading: "Revenue by month, each year", rows: monthRows, moneyCols: y.years.map((_, i) => i + 1) },
        ],
        notes: [COST_NOTE, y.firstRecord ? `Records in the app start on ${dayName(y.firstRecord)}; earlier years are in the paper registers.` : ""].filter(Boolean),
        chart: { data: Array.from({ length: 12 }, (_, i) => ({ month: monthName(`2000-${String(i + 1).padStart(2, "0")}`).slice(0, 3), ...Object.fromEntries(y.years.map((r) => [String(r.year), r.months[i]!.future ? 0 : n(r.months[i]!.revenue)])) })), xKey: "month", series: y.years.map((r) => ({ key: String(r.year), label: String(r.year), type: "line" as const })) },
      };
    }
    case "revenue": {
      const r = await get<Revenue>(`/reports/financial/revenue?${q}`);
      return {
        ...base,
        title: "Revenue report",
        figures: [
          ["Revenue", n(r.composition.revenue)],
          ["Items sold", n(r.composition.sales)],
          ["Charges", n(r.composition.otherIncome)],
          ["Discounts", n(r.composition.discounts)],
          ["Change vs previous period", pctCell(r.composition.change)],
          ["Large bills' share of value", pctCell(r.largeBills.share)],
        ],
        tables: [
          { name: "By customer type", heading: "Revenue by customer type", rows: [["Customer type", "Billed", "Share %", "Previous period", "Change %"], ...r.byCustomerType.map((t) => [t.label, n(t.amount), t.share ?? "", n(t.previous), t.change ?? ""] as Cell[])], moneyCols: [1, 3] },
          { name: "By customer", heading: "Revenue by customer", rows: [["#", "Customer", "Bills", "Billed", "Share %"], ...r.byCustomer.map((c, i) => [i + 1, c.name, c.bills, n(c.billed), c.share ?? ""] as Cell[])], moneyCols: [3] },
          { name: "By item", heading: "Revenue by item (line amounts)", rows: [["Item", "Bills", "Amount", "Share %", "Previous period", "Change %"], ...r.byItem.map((i) => [i.item, i.bills, n(i.amount), i.share ?? "", n(i.previous), i.change ?? ""] as Cell[])], moneyCols: [2, 4] },
          { name: "Large bills", heading: `Largest bills (${r.largeBills.rule.toLowerCase()})`, rows: [["Bill", "Date", "Customer", "Total", "Pending", "Status"], ...r.largeBills.bills.map((b) => [b.number, dayName(b.date), b.customer, n(b.total), n(b.outstanding), BILL_STATE[b.state] ?? b.state] as Cell[])], moneyCols: [3, 4] },
        ],
        notes: [
          "Revenue = items sold + charges − discounts, by bill date. Cancelled bills are excluded.",
          "CNC laser cutting, trailer body parts and iron sheets are not recorded as categories on bills; revenue is shown by item and by customer type instead.",
          r.typedShare ? `${r.typedShare.toFixed(1)}% of item sales were typed on bills rather than picked from the item list.` : "",
        ].filter(Boolean),
        chart: { data: r.byCustomerType.map((t) => ({ type: t.label, amount: n(t.amount) })), xKey: "type", series: [{ key: "amount", label: "Billed" }] },
      };
    }
    case "cashflow": {
      const g = defaultGranularity(range);
      const c = await get<CashFlow>(`/reports/financial/cashflow?${q}&granularity=${g}&scope=all`);
      return {
        ...base,
        title: "Cash flow report",
        figures: [
          ["Opening balance", n(c.opening)],
          ["Money in", n(c.inflow)],
          ["Money out", n(c.outflow)],
          ["Closing balance", n(c.closing)],
          ["Moved between own accounts (excluded)", n(c.movedBetweenOwnAccounts)],
          ["Surplus before cost of goods (accounting)", n(c.versusProfit.surplusBeforeCost)],
        ],
        tables: [
          { name: "Summary", heading: "Where the money came from and went", rows: [["Line", "Direction", "Amount"], ["Opening balance", "", n(c.opening)], ...c.categories.filter((x) => n(x.amount) !== 0).map((x) => [x.label, x.direction === "in" ? "In" : "Out", x.direction === "in" ? n(x.amount) : -n(x.amount)] as Cell[]), ["Closing balance", "", n(c.closing)]], moneyCols: [2] },
          { name: "By period", heading: `Cash flow by ${c.granularity}`, rows: [["Period", "Opening", "In", "Out", "Net", "Closing"], ...c.series.map((s) => [bucketLabel(s.key, c.granularity), n(s.opening), n(s.inflow), n(s.outflow), n(s.net), n(s.closing)] as Cell[])], moneyCols: [1, 2, 3, 4, 5] },
        ],
        notes: [
          "Cash flow counts money when it actually moves; profit counts bills and costs when they happen. Money moved between the shop's own cash, bank and wallet accounts is neither in nor out.",
          "Opening cash and bank balances from before the app was used are not recorded.",
        ],
        chart: { data: c.series.map((s) => ({ period: bucketLabel(s.key, c.granularity), in: n(s.inflow), out: n(s.outflow), closing: n(s.closing) })), xKey: "period", series: [{ key: "in", label: "Money in" }, { key: "out", label: "Money out" }, { key: "closing", label: "Closing balance", type: "line" }] },
      };
    }
    case "outstanding": {
      const c = await get<Customers>(`/reports/financial/customers?${q}`);
      const owing = c.customers.filter((x) => !x.isWalkIn && n(x.balanceEnd) !== 0).sort((a, b) => n(b.balanceEnd) - n(a.balanceEnd));
      return {
        ...base,
        title: "Customer outstanding report",
        figures: [
          ["Customers owe (period end)", n(c.totals.receivableEnd)],
          ["At the start of the period", n(c.totals.receivableStart)],
          ["Customers who owe", String(c.totals.owingCustomers)],
          ["Collected in the period", n(c.totals.collected)],
          ["Pending on bills today", n(c.totals.pendingOnBills)],
          ["Advances held", n(c.totals.advancesEnd)],
        ],
        tables: [
          { name: "Balances", heading: `Balances at ${dayName(range.to)}`, rows: [["Customer", "Code", "Owed at start", "Billed", "Collected", "Owed at end", "Part-paid bills", "Oldest unpaid bill", "Last payment"], ...owing.map((x) => [x.name, x.code, n(x.balanceStart), n(x.billed), n(x.collected), n(x.balanceEnd), x.partialBills, x.oldestPendingBill ? dayName(x.oldestPendingBill) : "", x.lastPayment ? dayName(x.lastPayment) : ""] as Cell[])], moneyCols: [2, 3, 4, 5] },
          { name: "Bill age", heading: "Pending on bills today, by age", rows: [["Age", "Bills", "Amount"], ...c.aging.map((a) => [`${a.bucket} days`, a.bills, n(a.amount)] as Cell[])], moneyCols: [2] },
        ],
        notes: [
          "Balances come from the customer khata (opening balances, bills, payments) and include opening balances brought forward from the paper khata, which are not on bills.",
          c.overdue.customersWithTerms === 0 ? "No customer has payment terms set, so bills are aged instead of being marked overdue." : `Overdue by agreed terms: Rs ${n(c.overdue.amount).toLocaleString("en-US")} on ${c.overdue.bills} bills.`,
        ],
        chart: { data: c.trend.map((t) => ({ month: monthName(t.month), owed: n(t.receivable) })), xKey: "month", series: [{ key: "owed", label: "Owed at month end" }] },
      };
    }
    case "expenses": {
      const e = await get<Expenses>(`/reports/financial/expenses?${q}`);
      const codes = Object.keys(e.headNames);
      return {
        ...base,
        title: "Expense report",
        figures: [
          ["Total expenses", n(e.totals.expenses)],
          ["Previous period", n(e.totals.previous)],
          ["Change", pctCell(e.totals.change)],
          ["Shop running costs", n(e.totals.operating)],
          ["Staff Eidi, bonuses & gifts", n(e.totals.staffBenefits)],
          ["Owner took (not an expense)", n(e.notExpenses.ownerDrawings)],
        ],
        tables: [
          { name: "By head", heading: "Expenses by head", rows: [["Head", "Group", "This period", "Previous period", "Change %", "Share %"], ...e.heads.map((h) => [h.name, h.group, n(h.amount), n(h.previous), h.change ?? "", h.share ?? ""] as Cell[])], moneyCols: [2, 3] },
          { name: "Monthly", heading: "Monthly expenses by head", rows: [["Month", ...codes.map((c) => e.headNames[c]!), "Total"], ...e.trend.map((t) => [monthName(t.month!, true), ...codes.map((c) => n(t[c])), n(t.total)] as Cell[])], moneyCols: [...codes.map((_, i) => i + 1), codes.length + 1] },
          ...(e.unusual.length ? [{ name: "Unusual", heading: "Unusual increases", rows: [["Head", "Reason", "Amount", "Compared with"], ...e.unusual.map((u) => [u.name, u.reason, n(u.amount), n(u.compareWith)] as Cell[])], moneyCols: [2, 3] }] : []),
        ],
        notes: [
          "Owner drawings and staff advances are money out but not expenses, and are shown separately.",
          ...e.notTracked.map((x) => `${x.name}: ${x.detail}`),
        ],
        chart: { data: e.trend.map((t) => ({ month: monthName(t.month!), total: n(t.total) })), xKey: "month", series: [{ key: "total", label: "Expenses" }] },
      };
    }
    case "staff": {
      if (!opts.canSeeStaff) throw new Error("Staff figures need access to the staff register.");
      const s = await get<Staff>(`/reports/financial/employees?${q}`);
      return {
        ...base,
        title: "Employee financial report",
        figures: [
          ["Advances given", n(s.totals.advancesGiven)],
          ["Advances repaid", n(s.totals.advancesRepaid)],
          ["Eidi, bonuses & gifts", n(s.totals.benefits)],
          ["Staff owe the shop (period end)", n(s.totals.outstandingEnd)],
          ["At the start of the period", n(s.totals.outstandingStart)],
        ],
        tables: [
          { name: "Employees", heading: "Each employee", rows: [["Employee", "Code", "Advances given", "Repaid", "Eidi", "Bonus & gifts", "Owes the shop", "Last repayment"], ...s.employees.map((e) => [e.name, e.code, n(e.advancesGiven), n(e.repaid), n(e.eidi), n(e.otherBenefits), n(e.outstanding), e.lastRepayment ? dayName(e.lastRepayment) : ""] as Cell[])], moneyCols: [2, 3, 4, 5, 6] },
          { name: "Transactions", heading: "Transactions in the period", rows: [["Date", "No.", "Employee", "Type", "Amount"], ...s.history.map((h) => [dayName(h.date), h.number, h.employee, h.label, n(h.amount)] as Cell[])], moneyCols: [4] },
        ],
        notes: ["Advances are owed back to the shop and are not expenses. Eidi, bonuses and gifts are expenses.", "Salaries are not recorded in the app."],
      };
    }
  }
}

/** Every report's tables in one workbook, with a summary sheet first. */
export function docSheets(doc: ReportDoc): Sheet[] {
  const summary: Sheet = {
    name: "Summary",
    title: [`Ittehad Iron & Hardware Store — ${doc.title}`, `Period: ${doc.period}`, `Generated: ${doc.generated}`],
    rows: [["Figure", "Value"], ...doc.figures.map(([k, v]) => [k, v] as Cell[]), [], ["Notes"], ...doc.notes.map((x) => [x] as Cell[])],
    moneyCols: [1],
    widths: [48, 22],
  };
  return [summary, ...doc.tables.map((t) => ({ ...t, title: [t.heading, `Period: ${doc.period}`] }))];
}
