import { Controller, Get, Injectable, Param, Query, Req } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db } from "../../platform/database/database.module.js";
import { AppError, parse } from "../../platform/http/errors.js";
import { fromPaisa, toPaisa } from "../../platform/http/money.js";
import { RequirePermission, type AuthedRequest } from "../../platform/iam/auth.js";
import { ACCOUNT } from "../ledger/ledger.js";
import { isoDateSchema, uuidSchema } from "../parties/customers.js";
import { addDays, addMonths, bucketOf, bucketSql, bucketsBetween, daysBetween, monthEnd, previousRange, type Granularity } from "./financial-dates.js";

/**
 * Financial Report: the owner's analysis of the record book.
 *
 * Every figure is read from the double-entry journal (journal_lines), the same source as
 * the khata, the day book and the dashboard, so the reports cannot disagree with them.
 * The figures that are easy to confuse are kept apart:
 *
 *  - REVENUE      income accounts by bill date: items sold + charges − discounts.
 *  - BILLED       what was put on customers' accounts by bills (equals revenue while no sales tax is charged).
 *  - COLLECTED    money that came into cash, bank and wallet accounts from customer payments (by payment date).
 *  - RECEIVABLE   what customers still owe at a date (their khata balances), never "revenue − collected".
 *  - EXPENSES     expense accounts (shop expenses + staff Eidi/bonuses/gifts). Owner drawings, staff advances
 *                 and moving money between the shop's own accounts are NOT expenses.
 *  - COST OF GOODS is not recorded anywhere (purchases are not entered), so gross and net profit are
 *    reported as unavailable instead of being guessed. "Surplus before cost of goods" is shown, clearly named.
 */

const MAX_DAYS = 366 * 15;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2019-03-31" → "31 Mar 2019", for sentences shown to the owner. */
const day = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
/** "2019-03" → "March 2019" */
const monthLong = (key: string) => `${MONTHS_LONG[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
const span = (r: Range) => (r.from === r.to ? day(r.from) : `${day(r.from)} – ${day(r.to)}`);

const rangeSchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((r) => r.from <= r.to, { message: "“From” must be on or before “To”", path: ["from"] })
  .refine((r) => daysBetween(r.from, r.to) <= MAX_DAYS, { message: "Choose a range of 15 years or less", path: ["from"] });

const cashFlowSchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
    granularity: z.enum(["day", "week", "month", "year"]).default("day"),
    scope: z.enum(["all", "cash"]).default("all"),
  })
  .refine((r) => r.from <= r.to, { message: "“From” must be on or before “To”", path: ["from"] })
  .refine((r) => daysBetween(r.from, r.to) <= MAX_DAYS, { message: "Choose a range of 15 years or less", path: ["from"] });

type Range = { from: string; to: string };

const p = (v: string | null | undefined) => toPaisa(v ?? "0");
const money = (paisa: number) => fromPaisa(paisa);

/** Percentage change, or null when there is nothing to compare with. */
export function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}
const share = (part: number, whole: number) => (whole === 0 ? null : Math.round((part / whole) * 1000) / 10);

/** Flows over a period, in paisa. */
export interface Flows {
  revenue: number;
  sales: number;
  otherIncome: number;
  discounts: number;
  billed: number;
  collected: number;
  expenses: number;
  operatingExpenses: number;
  staffBenefits: number;
  ownerDrawings: number;
  advancesGiven: number;
  advancesRepaid: number;
  billCount: number;
  billValue: number;
}

const emptyFlows = (): Flows => ({
  revenue: 0,
  sales: 0,
  otherIncome: 0,
  discounts: 0,
  billed: 0,
  collected: 0,
  expenses: 0,
  operatingExpenses: 0,
  staffBenefits: 0,
  ownerDrawings: 0,
  advancesGiven: 0,
  advancesRepaid: 0,
  billCount: 0,
  billValue: 0,
});

/** Balances at the end of a day, in paisa. */
export interface Snapshot {
  asOf: string;
  cash: number;
  bank: number;
  wallet: number;
  money: number;
  receivable: number;
  customerAdvances: number;
  owingCustomers: number;
  employeeAdvances: number;
}

function flowsOut(f: Flows) {
  const surplus = f.revenue - f.expenses;
  return {
    revenue: money(f.revenue),
    sales: money(f.sales),
    otherIncome: money(f.otherIncome),
    discounts: money(f.discounts),
    billed: money(f.billed),
    collected: money(f.collected),
    expenses: money(f.expenses),
    operatingExpenses: money(f.operatingExpenses),
    staffBenefits: money(f.staffBenefits),
    ownerDrawings: money(f.ownerDrawings),
    advancesGiven: money(f.advancesGiven),
    advancesRepaid: money(f.advancesRepaid),
    billCount: f.billCount,
    billValue: money(f.billValue),
    averageBill: f.billCount ? money(Math.round(f.billValue / f.billCount)) : null,
    /** Revenue − recorded expenses. NOT profit: the cost of the goods sold is not recorded. */
    surplusBeforeCost: money(surplus),
    surplusMargin: share(surplus, f.revenue),
    collectionRate: share(f.collected, f.billed),
  };
}

function snapshotOut(s: Snapshot) {
  return {
    asOf: s.asOf,
    cash: money(s.cash),
    bank: money(s.bank),
    wallet: money(s.wallet),
    money: money(s.money),
    receivable: money(s.receivable),
    customerAdvances: money(s.customerAdvances),
    owingCustomers: s.owingCustomers,
    employeeAdvances: money(s.employeeAdvances),
  };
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

const EMPLOYEE_ADVANCE_TYPES = ["SALARY_ADVANCE", "EMERGENCY_LOAN", "OTHER_ADVANCE"];
const TYPE_LABELS: Record<string, string> = {
  SALARY_ADVANCE: "Salary advance",
  EMERGENCY_LOAN: "Emergency loan",
  OTHER_ADVANCE: "Other advance",
  EIDI: "Eid Eidi",
  BONUS: "Bonus",
  GIFT: "Gift",
  OTHER_ASSISTANCE: "Other assistance",
  REPAYMENT: "Repayment",
};
const PARTY_TYPE_LABELS: Record<string, string> = {
  RETAIL: "Retail",
  WHOLESALE: "Wholesale / dealer",
  TRAILER_MAKER: "Trailer body maker",
  WORKSHOP: "Workshop",
  CONTRACTOR: "Contractor",
  MACHINE_CLIENT: "Press machine client",
  OTHER: "Other",
};

@Injectable()
export class FinancialReportService {
  constructor(@InjectDb() private readonly db: Db) {}

  private async today(): Promise<string> {
    const [r] = (await this.db.execute<{ d: string }>(sql`select (now() at time zone 'Asia/Karachi')::date::text as d`)).rows;
    return r!.d;
  }

  /** The first date anything was recorded, or null for an empty record book. */
  private async firstRecordDate(): Promise<string | null> {
    const [r] = (await this.db.execute<{ d: string | null }>(sql`select min(entry_date)::text as d from journal_entries`)).rows;
    return r?.d ?? null;
  }

  /**
   * Flows grouped into buckets (or one bucket 'all'). One pass over the journal for the
   * money, one over the bill register for counts. Reversals and edits are journal entries
   * too, so a cancelled bill or a reversed payment nets itself out.
   */
  async flows(range: Range, g: Granularity | "all" = "all"): Promise<Map<string, Flows>> {
    const bucket = sql.raw(bucketSql("je.entry_date", g));
    const rows = (
      await this.db.execute<Record<string, string>>(sql`
      select ${bucket} as k,
        coalesce(sum(jl.credit - jl.debit) filter (where a.type = 'INCOME'), 0)::numeric(18,2)::text as revenue,
        coalesce(sum(jl.credit - jl.debit) filter (where a.code = ${ACCOUNT.SALES}), 0)::numeric(18,2)::text as sales,
        coalesce(sum(jl.credit - jl.debit) filter (where a.code = ${ACCOUNT.OTHER_INCOME}), 0)::numeric(18,2)::text as other_income,
        coalesce(sum(jl.debit - jl.credit) filter (where a.code = ${ACCOUNT.SALES_DISCOUNTS}), 0)::numeric(18,2)::text as discounts,
        coalesce(sum(jl.debit - jl.credit) filter (where a.code = ${ACCOUNT.RECEIVABLE} and je.source_type = 'SALES_INVOICE'), 0)::numeric(18,2)::text as billed,
        coalesce(sum(jl.debit - jl.credit) filter (where a.money_kind is not null and je.source_type = 'PAYMENT'), 0)::numeric(18,2)::text as collected,
        coalesce(sum(jl.debit - jl.credit) filter (where a.type = 'EXPENSE'), 0)::numeric(18,2)::text as expenses,
        coalesce(sum(jl.debit - jl.credit) filter (where a.type = 'EXPENSE' and a.code in (${ACCOUNT.STAFF_EIDI}, ${ACCOUNT.STAFF_BONUSES}, ${ACCOUNT.STAFF_GIFTS})), 0)::numeric(18,2)::text as staff_benefits,
        coalesce(sum(jl.debit - jl.credit) filter (where a.code = ${ACCOUNT.OWNER_DRAWINGS}), 0)::numeric(18,2)::text as drawings,
        coalesce(sum(jl.debit - jl.credit) filter (where a.code = ${ACCOUNT.EMPLOYEE_ADVANCES} and et.type <> 'REPAYMENT'), 0)::numeric(18,2)::text as adv_given,
        coalesce(sum(jl.credit - jl.debit) filter (where a.code = ${ACCOUNT.EMPLOYEE_ADVANCES} and et.type = 'REPAYMENT'), 0)::numeric(18,2)::text as adv_repaid
      from journal_lines jl
      join journal_entries je on je.id = jl.entry_id
      join accounts a on a.id = jl.account_id
      left join employee_transactions et on je.source_type = 'EMPLOYEE_TX' and et.id = je.source_id
      where je.entry_date between ${range.from}::date and ${range.to}::date
      group by 1`)
    ).rows;
    const billBucket = sql.raw(bucketSql("si.invoice_date", g));
    const bills = (
      await this.db.execute<{ k: string; n: string; v: string }>(sql`
      select ${billBucket} as k, count(*)::text as n, coalesce(sum(si.grand_total), 0)::numeric(18,2)::text as v
      from sales_invoices si
      where si.status = 'POSTED' and si.invoice_date between ${range.from}::date and ${range.to}::date
      group by 1`)
    ).rows;
    const out = new Map<string, Flows>();
    for (const r of rows) {
      const f = emptyFlows();
      f.revenue = p(r.revenue);
      f.sales = p(r.sales);
      f.otherIncome = p(r.other_income);
      f.discounts = p(r.discounts);
      f.billed = p(r.billed);
      f.collected = p(r.collected);
      f.expenses = p(r.expenses);
      f.staffBenefits = p(r.staff_benefits);
      f.operatingExpenses = f.expenses - f.staffBenefits;
      f.ownerDrawings = p(r.drawings);
      f.advancesGiven = p(r.adv_given);
      f.advancesRepaid = p(r.adv_repaid);
      out.set(r.k!, f);
    }
    for (const b of bills) {
      const f = out.get(b.k) ?? emptyFlows();
      f.billCount = Number(b.n);
      f.billValue = p(b.v);
      out.set(b.k, f);
    }
    return out;
  }

  async totals(range: Range): Promise<Flows> {
    return (await this.flows(range)).get("all") ?? emptyFlows();
  }

  /** Balances at the end of each given date (inclusive). */
  async snapshots(dates: string[]): Promise<Map<string, Snapshot>> {
    const out = new Map<string, Snapshot>();
    if (!dates.length) return out;
    const list = [...new Set(dates)].join(",");
    const rows = (
      await this.db.execute<Record<string, string>>(sql`
      with ends as (select unnest(string_to_array(${list}, ','))::date as e),
      l as (
        select je.entry_date as d, a.code, a.money_kind as mk, jl.party_id, jl.debit - jl.credit as net
        from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id
        where a.money_kind is not null or a.code in (${ACCOUNT.RECEIVABLE}, ${ACCOUNT.EMPLOYEE_ADVANCES})),
      pb as (
        select ends.e, l.party_id, sum(l.net) as bal
        from ends join l on l.d <= ends.e and l.code = ${ACCOUNT.RECEIVABLE}
        group by ends.e, l.party_id)
      select ends.e::text as e,
        coalesce((select sum(net) from l where l.d <= ends.e and l.mk = 'CASH'), 0)::numeric(18,2)::text as cash,
        coalesce((select sum(net) from l where l.d <= ends.e and l.mk = 'BANK'), 0)::numeric(18,2)::text as bank,
        coalesce((select sum(net) from l where l.d <= ends.e and l.mk = 'WALLET'), 0)::numeric(18,2)::text as wallet,
        coalesce((select sum(net) from l where l.d <= ends.e and l.code = ${ACCOUNT.EMPLOYEE_ADVANCES}), 0)::numeric(18,2)::text as adv,
        coalesce((select sum(bal) from pb where pb.e = ends.e and bal > 0), 0)::numeric(18,2)::text as owed,
        coalesce((select -sum(bal) from pb where pb.e = ends.e and bal < 0), 0)::numeric(18,2)::text as advances,
        (select count(*) from pb where pb.e = ends.e and bal > 0)::text as owing
      from ends`)
    ).rows;
    for (const r of rows) {
      const cash = p(r.cash);
      const bank = p(r.bank);
      const wallet = p(r.wallet);
      out.set(r.e!, {
        asOf: r.e!,
        cash,
        bank,
        wallet,
        money: cash + bank + wallet,
        receivable: p(r.owed),
        customerAdvances: p(r.advances),
        owingCustomers: Number(r.owing),
        employeeAdvances: p(r.adv),
      });
    }
    return out;
  }

  /** Expense accounts with their totals per bucket (paisa). Every expense head is listed, even at zero. */
  private async expensesByAccount(range: Range, g: Granularity | "all" = "all") {
    const bucket = sql.raw(bucketSql("je.entry_date", g));
    const heads = (
      await this.db.execute<{ code: string; name: string }>(sql`select code, name from accounts where type = 'EXPENSE' and is_postable order by code`)
    ).rows;
    const rows = (
      await this.db.execute<{ k: string; code: string; amount: string }>(sql`
      select ${bucket} as k, a.code, sum(jl.debit - jl.credit)::numeric(18,2)::text as amount
      from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id
      where a.type = 'EXPENSE' and je.entry_date between ${range.from}::date and ${range.to}::date
      group by 1, 2`)
    ).rows;
    const byBucket = new Map<string, Map<string, number>>();
    for (const r of rows) {
      const m = byBucket.get(r.k) ?? new Map<string, number>();
      m.set(r.code, p(r.amount));
      byBucket.set(r.k, m);
    }
    return { heads, byBucket };
  }

  // ───────────────────────────── Overview ─────────────────────────────

  async overview(query: unknown) {
    const range = parse(rangeSchema, query);
    const prev = previousRange(range.from, range.to);
    const today = await this.today();
    const [cur, before] = await Promise.all([this.totals(range), this.totals(prev)]);
    const snaps = await this.snapshots([range.to, prev.to, addDays(range.from, -1)]);
    const end = snaps.get(range.to)!;
    const prevEnd = snaps.get(prev.to)!;
    const start = snaps.get(addDays(range.from, -1))!;

    // Twelve months ending with the range's last month, for the trend chart and the insights.
    const trendFrom = `${addMonths(range.to, -11).slice(0, 7)}-01`;
    const trendRange = { from: trendFrom, to: range.to };
    const monthly = await this.flows(trendRange, "month");
    const months = bucketsBetween(trendFrom, range.to, "month");
    const monthEnds = months.map((m) => m.to);
    const monthSnaps = await this.snapshots(monthEnds);
    const trend = months.map((m) => {
      const f = monthly.get(m.key) ?? emptyFlows();
      return { month: m.key, revenue: money(f.revenue), collected: money(f.collected), expenses: money(f.expenses), surplusBeforeCost: money(f.revenue - f.expenses), receivable: money(monthSnaps.get(m.to)!.receivable) };
    });

    const first = await this.firstRecordDate();
    const kpi = (c: number, b: number) => ({ current: money(c), previous: money(b), change: pctChange(c, b) });
    const topCustomers = await this.customerRows(range);
    const typeRevenue = await this.revenueByCustomerType(range);
    const typeRevenuePrev = await this.revenueByCustomerType(prev);
    const gaps = await this.dataGaps(range, cur);

    return {
      range,
      previous: prev,
      today,
      firstRecord: first,
      current: flowsOut(cur),
      prior: flowsOut(before),
      kpis: {
        revenue: kpi(cur.revenue, before.revenue),
        expenses: kpi(cur.expenses, before.expenses),
        surplusBeforeCost: kpi(cur.revenue - cur.expenses, before.revenue - before.expenses),
        collected: kpi(cur.collected, before.collected),
        billed: kpi(cur.billed, before.billed),
        billCount: { current: cur.billCount, previous: before.billCount, change: pctChange(cur.billCount, before.billCount) },
        averageBill: kpi(cur.billCount ? Math.round(cur.billValue / cur.billCount) : 0, before.billCount ? Math.round(before.billValue / before.billCount) : 0),
        receivable: kpi(end.receivable, prevEnd.receivable),
        customerAdvances: kpi(end.customerAdvances, prevEnd.customerAdvances),
        cashInHand: kpi(end.cash, prevEnd.cash),
        moneyTotal: kpi(end.money, prevEnd.money),
        employeeAdvances: kpi(end.employeeAdvances, prevEnd.employeeAdvances),
        ownerDrawings: kpi(cur.ownerDrawings, before.ownerDrawings),
      },
      /** Gross and net profit need the cost of goods sold, which is not recorded. */
      unavailable: {
        grossProfit: "The cost of the iron and hardware sold is not recorded (no purchases are entered), so gross profit can't be calculated.",
        netProfit: "Net profit needs the cost of goods sold and all running costs (salaries are not recorded either).",
        directCosts: "Purchase and material costs are not recorded.",
      },
      start: snapshotOut(start),
      end: snapshotOut(end),
      trend,
      insights: this.insights({ range, prev, cur, before, end, start, prevEnd, trend: months.map((m) => ({ key: m.key, f: monthly.get(m.key) ?? emptyFlows(), owed: monthSnaps.get(m.to)!.receivable })), customers: topCustomers, typeRevenue, typeRevenuePrev, today }),
      dataGaps: gaps,
    };
  }

  // ───────────────────────────── Monthly / yearly ─────────────────────────────

  async monthly(query: unknown) {
    const range = parse(rangeSchema, query);
    const today = await this.today();
    const buckets = bucketsBetween(range.from, range.to, "month");
    const flows = await this.flows(range, "month");
    const snaps = await this.snapshots(buckets.map((b) => b.to));
    const { heads, byBucket } = await this.expensesByAccount(range, "month");
    // The month before the range, so the first month has a growth figure too.
    const before = await this.totals({ from: `${addMonths(range.from, -1).slice(0, 7)}-01`, to: addDays(`${range.from.slice(0, 7)}-01`, -1) });

    let prevRevenue = before.revenue;
    const months = buckets.map((b) => {
      const f = flows.get(b.key) ?? emptyFlows();
      const s = snaps.get(b.to)!;
      const exp = byBucket.get(b.key);
      const row = {
        month: b.key,
        from: b.from,
        to: b.to,
        complete: b.to >= monthEnd(b.from) && monthEnd(b.from) <= today,
        ...flowsOut(f),
        receivableAtEnd: money(s.receivable),
        cashAtEnd: money(s.cash),
        moneyAtEnd: money(s.money),
        revenueGrowth: pctChange(f.revenue, prevRevenue),
        expensesByHead: heads.map((h) => ({ code: h.code, name: h.name, amount: money(exp?.get(h.code) ?? 0) })).filter((e) => e.amount !== "0.00"),
      };
      prevRevenue = f.revenue;
      return row;
    });

    // Months before the first record are "not recorded", not "no business": never rank them.
    const first = await this.firstRecordDate();
    const recorded = months.filter((m) => first !== null && m.to >= first);
    const ranked = recorded.filter((m) => m.complete && m.to <= today);
    const pool = ranked.length ? ranked : recorded;
    const byRevenue = [...pool].sort((a, b) => p(b.revenue) - p(a.revenue));
    const totals = await this.totals(range);
    return {
      range,
      today,
      months,
      best: byRevenue[0] ? { month: byRevenue[0].month, revenue: byRevenue[0].revenue } : null,
      worst: byRevenue.length > 1 ? { month: byRevenue.at(-1)!.month, revenue: byRevenue.at(-1)!.revenue } : null,
      rankedOn: ranked.length ? "complete months since records began" : "months since records began",
      firstRecord: first,
      totals: flowsOut(totals),
    };
  }

  async yearly() {
    const today = await this.today();
    const first = await this.firstRecordDate();
    const firstYear = Number((first ?? today).slice(0, 4));
    const lastYear = Number(today.slice(0, 4));
    const range = { from: `${firstYear}-01-01`, to: today };
    const [byYear, byMonth] = await Promise.all([this.flows(range, "year"), this.flows(range, "month")]);
    const yearEnds: string[] = [];
    for (let y = firstYear; y <= lastYear; y++) yearEnds.push(y === lastYear ? today : `${y}-12-31`);
    const snaps = await this.snapshots(yearEnds);

    const years = [];
    let prev: Flows | null = null;
    for (let y = firstYear; y <= lastYear; y++) {
      const f = byYear.get(String(y)) ?? emptyFlows();
      const s = snaps.get(y === lastYear ? today : `${y}-12-31`)!;
      const monthsOfYear = Array.from({ length: 12 }, (_, i) => {
        const key = `${y}-${String(i + 1).padStart(2, "0")}`;
        const mf = byMonth.get(key) ?? emptyFlows();
        return { month: key, revenue: mf.revenue, expenses: mf.expenses, collected: mf.collected, future: `${key}-01` > today };
      });
      const active = monthsOfYear.filter((m) => !m.future && (m.revenue !== 0 || m.collected !== 0 || m.expenses !== 0));
      const sorted = [...active].sort((a, b) => b.revenue - a.revenue);
      years.push({
        year: y,
        toDate: y === lastYear ? today : null,
        ...flowsOut(f),
        receivableAtEnd: money(s.receivable),
        moneyAtEnd: money(s.money),
        revenueGrowth: prev ? pctChange(f.revenue, prev.revenue) : null,
        surplusGrowth: prev ? pctChange(f.revenue - f.expenses, prev.revenue - prev.expenses) : null,
        collectedGrowth: prev ? pctChange(f.collected, prev.collected) : null,
        bestMonth: sorted[0] ? { month: sorted[0].month, revenue: money(sorted[0].revenue) } : null,
        worstMonth: sorted.length > 1 ? { month: sorted.at(-1)!.month, revenue: money(sorted.at(-1)!.revenue) } : null,
        months: monthsOfYear.map((m) => ({ month: m.month, revenue: money(m.revenue), expenses: money(m.expenses), collected: money(m.collected), future: m.future })),
      });
      prev = f;
    }
    return { today, firstRecord: first, years };
  }

  // ───────────────────────────── Revenue ─────────────────────────────

  private async revenueByCustomerType(range: Range): Promise<Map<string, number>> {
    const rows = (
      await this.db.execute<{ t: string; amount: string }>(sql`
      select case when pa.is_walk_in then 'WALK_IN' else pa.party_type end as t, sum(jl.debit - jl.credit)::numeric(18,2)::text as amount
      from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id
      join parties pa on pa.id = jl.party_id
      where a.code = ${ACCOUNT.RECEIVABLE} and je.source_type = 'SALES_INVOICE' and je.entry_date between ${range.from}::date and ${range.to}::date
      group by 1`)
    ).rows;
    return new Map(rows.map((r) => [r.t, p(r.amount)]));
  }

  /** Line totals of the current version of each posted bill in the range, by item. */
  private async revenueByItem(range: Range) {
    return (
      await this.db.execute<{ item: string; size: string | null; listed: boolean; amount: string; lines: string; bills: string; qty: string | null; unit: string | null }>(sql`
      select coalesce(pr.name, 'Typed on the bill (not from the item list)') as item,
             case when pr.id is null then null else pr.size end as size,
             pr.id is not null as listed,
             sum(l.line_total)::numeric(18,2)::text as amount,
             count(*)::text as lines,
             count(distinct si.id)::text as bills,
             case when pr.id is not null and count(distinct coalesce(l.unit, pr.unit)) = 1 then sum(l.qty)::text end as qty,
             case when pr.id is not null then min(coalesce(l.unit, pr.unit)) end as unit
      from sales_invoices si
      join sales_invoice_lines l on l.invoice_id = si.id and l.revision = si.revision
      left join products pr on pr.id = l.product_id
      where si.status = 'POSTED' and si.invoice_date between ${range.from}::date and ${range.to}::date
      group by 1, 2, 3`)
    ).rows;
  }

  async revenue(query: unknown) {
    const range = parse(rangeSchema, query);
    const prev = previousRange(range.from, range.to);
    const [cur, before, items, itemsPrev, types, typesPrev, customers] = await Promise.all([
      this.totals(range),
      this.totals(prev),
      this.revenueByItem(range),
      this.revenueByItem(prev),
      this.revenueByCustomerType(range),
      this.revenueByCustomerType(prev),
      this.customerRows(range),
    ]);

    // Items grouped by name (all sizes together), each with its sizes.
    const groups = new Map<string, { item: string; listed: boolean; amount: number; lines: number; bills: number; sizes: Array<{ size: string | null; amount: number; qty: string | null; unit: string | null }> }>();
    for (const r of items) {
      const g = groups.get(r.item) ?? { item: r.item, listed: r.listed, amount: 0, lines: 0, bills: 0, sizes: [] };
      g.amount += p(r.amount);
      g.lines += Number(r.lines);
      g.bills += Number(r.bills);
      g.sizes.push({ size: r.size, amount: p(r.amount), qty: r.qty, unit: r.unit });
      groups.set(r.item, g);
    }
    const prevByItem = new Map<string, number>();
    for (const r of itemsPrev) prevByItem.set(r.item, (prevByItem.get(r.item) ?? 0) + p(r.amount));
    const lineTotal = [...groups.values()].reduce((s, g) => s + g.amount, 0);
    const typed = groups.get("Typed on the bill (not from the item list)")?.amount ?? 0;

    const topTyped = (
      await this.db.execute<{ description: string; amount: string; lines: string }>(sql`
      select min(btrim(l.description)) as description, sum(l.line_total)::numeric(18,2)::text as amount, count(*)::text as lines
      from sales_invoices si join sales_invoice_lines l on l.invoice_id = si.id and l.revision = si.revision
      where si.status = 'POSTED' and l.product_id is null and si.invoice_date between ${range.from}::date and ${range.to}::date
      group by lower(regexp_replace(btrim(l.description), '[[:space:]]+', ' ', 'g'))
      order by sum(l.line_total) desc limit 15`)
    ).rows;

    // Large bills: the top tenth of bills by value in the range (at least one).
    const bills = (
      await this.db.execute<{ id: string; number: string; invoice_date: string; customer: string; total: string; outstanding: string; state: string; customer_id: string }>(sql`
      select si.id, si.number, si.invoice_date::text, si.customer_name_snapshot as customer, si.customer_id, si.grand_total::text as total, b.outstanding::text as outstanding, b.payment_state as state
      from sales_invoices si join v_sales_invoice_balances b on b.id = si.id
      where si.status = 'POSTED' and si.invoice_date between ${range.from}::date and ${range.to}::date
      order by si.grand_total desc, si.number`)
    ).rows;
    const largeCount = bills.length ? Math.max(1, Math.ceil(bills.length / 10)) : 0;
    const large = bills.slice(0, largeCount);
    const largeValue = large.reduce((s, b) => s + p(b.total), 0);
    const allValue = bills.reduce((s, b) => s + p(b.total), 0);

    const typeRows = [...new Set([...types.keys(), ...typesPrev.keys()])]
      .map((t) => ({ type: t, label: t === "WALK_IN" ? "Walk-in counter sales" : (PARTY_TYPE_LABELS[t] ?? t), amount: money(types.get(t) ?? 0), previous: money(typesPrev.get(t) ?? 0), change: pctChange(types.get(t) ?? 0, typesPrev.get(t) ?? 0), share: share(types.get(t) ?? 0, cur.billed) }))
      .sort((a, b) => p(b.amount) - p(a.amount));

    return {
      range,
      previous: prev,
      composition: {
        sales: money(cur.sales),
        otherIncome: money(cur.otherIncome),
        discounts: money(cur.discounts),
        revenue: money(cur.revenue),
        previousRevenue: money(before.revenue),
        change: pctChange(cur.revenue, before.revenue),
      },
      /** The item lines must add up to the Sales account; a difference is shown, never hidden. */
      reconciliation: { itemLines: money(lineTotal), salesAccount: money(cur.sales), difference: money(cur.sales - lineTotal) },
      byItem: [...groups.values()]
        .sort((a, b) => b.amount - a.amount)
        .map((g) => ({
          item: g.item,
          listed: g.listed,
          amount: money(g.amount),
          previous: money(prevByItem.get(g.item) ?? 0),
          change: pctChange(g.amount, prevByItem.get(g.item) ?? 0),
          share: share(g.amount, lineTotal),
          lines: g.lines,
          bills: g.bills,
          sizes: g.sizes.sort((a, b) => b.amount - a.amount).map((s) => ({ ...s, amount: money(s.amount) })),
        })),
      typedShare: share(typed, lineTotal),
      topTyped: topTyped.map((t) => ({ description: t.description, amount: t.amount, lines: Number(t.lines) })),
      byCustomerType: typeRows,
      byCustomer: customers
        .filter((c) => c.billed !== 0)
        .sort((a, b) => b.billed - a.billed)
        .slice(0, 25)
        .map((c) => ({ id: c.id, code: c.code, name: c.name, isWalkIn: c.isWalkIn, type: c.type, billed: money(c.billed), share: share(c.billed, cur.billed), bills: c.bills })),
      largeBills: {
        rule: "The largest tenth of the bills in the period, by bill total",
        count: largeCount,
        billCount: bills.length,
        value: money(largeValue),
        share: share(largeValue, allValue),
        threshold: large.length ? large.at(-1)!.total : null,
        bills: bills.slice(0, Math.max(10, largeCount)).map((b) => ({ id: b.id, number: b.number, date: b.invoice_date, customer: b.customer, customerId: b.customer_id, total: b.total, outstanding: b.outstanding, state: b.state })),
      },
    };
  }

  // ───────────────────────────── Customers ─────────────────────────────

  /** Every customer (and the walk-in account) with their figures for the range, in paisa. */
  private async customerRows(range: Range) {
    const startDay = addDays(range.from, -1);
    const rows = (
      await this.db.execute<Record<string, string | boolean | null>>(sql`
      with r as (
        select jl.party_id, je.entry_date as d, je.source_type as st, jl.debit - jl.credit as net
        from journal_lines jl join journal_entries je on je.id = jl.entry_id
        where jl.account_id = (select id from accounts where code = ${ACCOUNT.RECEIVABLE}))
      select pa.id, pa.code, coalesce(pa.business_name, pa.name) as name, pa.party_type as type, pa.is_walk_in as walk_in, cp.payment_terms_days::text as terms,
        coalesce(sum(r.net) filter (where r.st = 'SALES_INVOICE' and r.d between ${range.from}::date and ${range.to}::date), 0)::numeric(18,2)::text as billed,
        coalesce(-sum(r.net) filter (where r.st = 'PAYMENT' and r.d between ${range.from}::date and ${range.to}::date), 0)::numeric(18,2)::text as collected,
        coalesce(sum(r.net) filter (where r.d <= ${startDay}::date), 0)::numeric(18,2)::text as balance_start,
        coalesce(sum(r.net) filter (where r.d <= ${range.to}::date), 0)::numeric(18,2)::text as balance_end,
        (select count(*) from sales_invoices si where si.customer_id = pa.id and si.status = 'POSTED' and si.invoice_date between ${range.from}::date and ${range.to}::date)::text as bills,
        (select count(*) from sales_invoices si join v_sales_invoice_balances b on b.id = si.id where si.customer_id = pa.id and si.status = 'POSTED' and b.payment_state = 'PARTIAL' and si.invoice_date between ${range.from}::date and ${range.to}::date)::text as partial_bills,
        (select count(*) from sales_invoices si join v_sales_invoice_balances b on b.id = si.id where si.customer_id = pa.id and si.status = 'POSTED' and b.payment_state = 'PENDING' and si.invoice_date between ${range.from}::date and ${range.to}::date)::text as unpaid_bills,
        (select count(*) from payments py where py.party_id = pa.id and py.status = 'POSTED' and py.payment_date between ${range.from}::date and ${range.to}::date)::text as payments,
        (select max(py.payment_date)::text from payments py where py.party_id = pa.id and py.status = 'POSTED' and py.payment_date <= ${range.to}::date) as last_payment
      from parties pa
      join customer_profiles cp on cp.party_id = pa.id
      left join r on r.party_id = pa.id
      group by pa.id, cp.payment_terms_days`)
    ).rows;
    return rows.map((r) => ({
      id: r.id as string,
      code: r.code as string,
      name: r.walk_in ? "Walk-in counter sales" : (r.name as string),
      type: r.walk_in ? "WALK_IN" : (r.type as string),
      isWalkIn: !!r.walk_in,
      terms: Number(r.terms),
      billed: p(r.billed as string),
      collected: p(r.collected as string),
      balanceStart: p(r.balance_start as string),
      balanceEnd: p(r.balance_end as string),
      bills: Number(r.bills),
      partialBills: Number(r.partial_bills),
      unpaidBills: Number(r.unpaid_bills),
      payments: Number(r.payments),
      lastPayment: (r.last_payment as string | null) ?? null,
    }));
  }

  async customers(query: unknown) {
    const range = parse(rangeSchema, query);
    const today = await this.today();
    const rows = await this.customerRows(range);
    const khata = rows.filter((r) => !r.isWalkIn);
    const totalBilled = rows.reduce((s, r) => s + r.billed, 0);

    // Age of what is still pending on bills, today (bill ages only make sense against today).
    const aging = (
      await this.db.execute<{ bucket: string; amount: string; bills: string }>(sql`
      select case when ${today}::date - si.invoice_date <= 30 then '0-30'
                  when ${today}::date - si.invoice_date <= 60 then '31-60'
                  when ${today}::date - si.invoice_date <= 90 then '61-90'
                  else '90+' end as bucket,
             sum(b.outstanding)::numeric(18,2)::text as amount, count(*)::text as bills
      from sales_invoices si join v_sales_invoice_balances b on b.id = si.id
      where si.status = 'POSTED' and b.outstanding > 0
      group by 1`)
    ).rows;
    const agingMap = new Map(aging.map((a) => [a.bucket, a]));
    const pendingOnBills = aging.reduce((s, a) => s + p(a.amount), 0);

    const withTerms = khata.filter((c) => c.terms > 0).length;
    const overdue = (
      await this.db.execute<{ amount: string; bills: string; customers: string }>(sql`
      select coalesce(sum(b.outstanding), 0)::numeric(18,2)::text as amount, count(*)::text as bills, count(distinct si.customer_id)::text as customers
      from sales_invoices si join v_sales_invoice_balances b on b.id = si.id join customer_profiles cp on cp.party_id = si.customer_id
      where si.status = 'POSTED' and b.outstanding > 0 and cp.payment_terms_days > 0 and si.invoice_date + cp.payment_terms_days < ${today}::date`)
    ).rows[0]!;

    const oldest = (
      await this.db.execute<{ customer_id: string; oldest: string }>(sql`
      select si.customer_id, min(si.invoice_date)::text as oldest
      from sales_invoices si join v_sales_invoice_balances b on b.id = si.id
      where si.status = 'POSTED' and b.outstanding > 0 group by 1`)
    ).rows;
    const oldestMap = new Map(oldest.map((o) => [o.customer_id, o.oldest]));

    // Total receivable at each month end, for the trend (up to 24 months ending with the range).
    const trendStart = daysBetween(range.from, range.to) > 730 ? `${addMonths(range.to, -23).slice(0, 7)}-01` : range.from;
    const months = bucketsBetween(trendStart, range.to, "month");
    const snaps = await this.snapshots(months.map((m) => m.to));
    const flows = await this.flows({ from: trendStart, to: range.to }, "month");

    const out = (c: (typeof rows)[number]) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      type: c.type,
      isWalkIn: c.isWalkIn,
      billed: money(c.billed),
      collected: money(c.collected),
      balanceStart: money(c.balanceStart),
      balanceEnd: money(c.balanceEnd),
      balanceChange: money(c.balanceEnd - c.balanceStart),
      bills: c.bills,
      partialBills: c.partialBills,
      unpaidBills: c.unpaidBills,
      payments: c.payments,
      lastPayment: c.lastPayment,
      oldestPendingBill: oldestMap.get(c.id) ?? null,
      shareOfBilled: share(c.billed, totalBilled),
    });

    const active = rows.filter((r) => r.billed !== 0 || r.collected !== 0 || r.balanceEnd !== 0 || r.balanceStart !== 0);
    return {
      range,
      today,
      totals: {
        billed: money(totalBilled),
        collected: money(rows.reduce((s, r) => s + r.collected, 0)),
        receivableStart: money(khata.reduce((s, r) => s + Math.max(0, r.balanceStart), 0)),
        receivableEnd: money(khata.reduce((s, r) => s + Math.max(0, r.balanceEnd), 0)),
        advancesEnd: money(khata.reduce((s, r) => s + Math.max(0, -r.balanceEnd), 0)),
        owingCustomers: khata.filter((r) => r.balanceEnd > 0).length,
        activeCustomers: rows.filter((r) => r.billed !== 0 || r.collected !== 0).length,
        pendingOnBills: money(pendingOnBills),
      },
      customers: active.map(out),
      partialPayers: khata
        .filter((c) => c.partialBills > 0)
        .sort((a, b) => b.partialBills - a.partialBills || b.balanceEnd - a.balanceEnd)
        .slice(0, 15)
        .map((c) => ({ ...out(c), partialShare: share(c.partialBills, c.bills) })),
      aging: ["0-30", "31-60", "61-90", "90+"].map((b) => ({ bucket: b, amount: agingMap.get(b)?.amount ?? "0.00", bills: Number(agingMap.get(b)?.bills ?? 0) })),
      overdue: {
        customersWithTerms: withTerms,
        amount: overdue.amount,
        bills: Number(overdue.bills),
        customers: Number(overdue.customers),
      },
      trend: months.map((m) => {
        const f = flows.get(m.key) ?? emptyFlows();
        return { month: m.key, receivable: money(snaps.get(m.to)!.receivable), billed: money(f.billed), collected: money(f.collected) };
      }),
    };
  }

  async customer(id: string, query: unknown) {
    const range = parse(rangeSchema, query);
    const [c] = (
      await this.db.execute<{ id: string; code: string; name: string; type: string; walk_in: boolean; phone: string | null }>(sql`
      select pa.id, pa.code, coalesce(pa.business_name, pa.name) as name, pa.party_type as type, pa.is_walk_in as walk_in,
             (select phone from party_contacts pc where pc.party_id = pa.id order by pc.id limit 1) as phone
      from parties pa join customer_profiles cp on cp.party_id = pa.id where pa.id = ${id}`)
    ).rows;
    if (!c) throw new AppError(404, "NOT_FOUND", "Customer not found");
    const trendStart = daysBetween(range.from, range.to) < 300 ? `${addMonths(range.to, -11).slice(0, 7)}-01` : range.from;
    const months = bucketsBetween(trendStart, range.to, "month");
    const monthly = (
      await this.db.execute<{ k: string; billed: string; collected: string }>(sql`
      select to_char(je.entry_date, 'YYYY-MM') as k,
        coalesce(sum(jl.debit - jl.credit) filter (where je.source_type = 'SALES_INVOICE'), 0)::numeric(18,2)::text as billed,
        coalesce(-sum(jl.debit - jl.credit) filter (where je.source_type = 'PAYMENT'), 0)::numeric(18,2)::text as collected
      from journal_lines jl join journal_entries je on je.id = jl.entry_id
      where jl.party_id = ${id} and jl.account_id = (select id from accounts where code = ${ACCOUNT.RECEIVABLE})
        and je.entry_date between ${trendStart}::date and ${range.to}::date
      group by 1`)
    ).rows;
    const [opening] = (
      await this.db.execute<{ b: string }>(sql`
      select coalesce(sum(jl.debit - jl.credit), 0)::numeric(18,2)::text as b
      from journal_lines jl join journal_entries je on je.id = jl.entry_id
      where jl.party_id = ${id} and jl.account_id = (select id from accounts where code = ${ACCOUNT.RECEIVABLE}) and je.entry_date < ${trendStart}::date`)
    ).rows;
    const byMonth = new Map(monthly.map((m) => [m.k, m]));
    let running = p(opening?.b);
    // Other entries (opening balance) move the balance too, so the running balance uses all lines.
    const allLines = (
      await this.db.execute<{ k: string; net: string }>(sql`
      select to_char(je.entry_date, 'YYYY-MM') as k, sum(jl.debit - jl.credit)::numeric(18,2)::text as net
      from journal_lines jl join journal_entries je on je.id = jl.entry_id
      where jl.party_id = ${id} and jl.account_id = (select id from accounts where code = ${ACCOUNT.RECEIVABLE})
        and je.entry_date between ${trendStart}::date and ${range.to}::date
      group by 1`)
    ).rows;
    const netMap = new Map(allLines.map((l) => [l.k, p(l.net)]));
    const trend = months.map((m) => {
      running += netMap.get(m.key) ?? 0;
      const r = byMonth.get(m.key);
      return { month: m.key, billed: r?.billed ?? "0.00", collected: r?.collected ?? "0.00", balance: money(running) };
    });
    const payments = (
      await this.db.execute<{ id: string; number: string; date: string; amount: string; methods: string; allocated: string }>(sql`
      select py.id, py.number, py.payment_date::text as date, py.total_amount::text as amount,
             (select string_agg(distinct pl.method, ', ') from payment_lines pl where pl.payment_id = py.id) as methods,
             coalesce((select sum(pa.amount) from payment_allocations pa where pa.payment_id = py.id), 0)::numeric(18,2)::text as allocated
      from payments py where py.party_id = ${id} and py.status = 'POSTED' and py.payment_date between ${range.from}::date and ${range.to}::date
      order by py.payment_date desc, py.number desc limit 50`)
    ).rows;
    const bills = (
      await this.db.execute<{ id: string; number: string; date: string; total: string; paid: string; outstanding: string; state: string }>(sql`
      select si.id, si.number, si.invoice_date::text as date, si.grand_total::text as total, b.paid::text as paid, b.outstanding::text as outstanding, b.payment_state as state
      from sales_invoices si join v_sales_invoice_balances b on b.id = si.id
      where si.customer_id = ${id} and si.status = 'POSTED' and si.invoice_date between ${range.from}::date and ${range.to}::date
      order by si.invoice_date desc, si.number desc limit 50`)
    ).rows;
    return {
      customer: { id: c.id, code: c.code, name: c.walk_in ? "Walk-in counter sales" : c.name, type: c.walk_in ? "WALK_IN" : c.type, isWalkIn: c.walk_in, phone: c.phone },
      range,
      trend,
      payments,
      bills,
    };
  }

  // ───────────────────────────── Expenses ─────────────────────────────

  async expenses(query: unknown) {
    const range = parse(rangeSchema, query);
    const prev = previousRange(range.from, range.to);
    const [cur, before, curTotals, prevTotals] = await Promise.all([this.expensesByAccount(range), this.expensesByAccount(prev), this.totals(range), this.totals(prev)]);
    const curMap = cur.byBucket.get("all") ?? new Map<string, number>();
    const prevMap = before.byBucket.get("all") ?? new Map<string, number>();

    const trendStart = daysBetween(range.from, range.to) < 300 ? `${addMonths(range.to, -11).slice(0, 7)}-01` : daysBetween(range.from, range.to) > 730 ? `${addMonths(range.to, -23).slice(0, 7)}-01` : range.from;
    const months = bucketsBetween(trendStart, range.to, "month");
    const trend = await this.expensesByAccount({ from: trendStart, to: range.to }, "month");
    const trendFlows = await this.flows({ from: trendStart, to: range.to }, "month");

    const heads = cur.heads.map((h) => {
      const a = curMap.get(h.code) ?? 0;
      const b = prevMap.get(h.code) ?? 0;
      return { code: h.code, name: h.name, group: h.code.startsWith("57") ? "Staff benefits" : "Shop running costs", amount: money(a), previous: money(b), change: pctChange(a, b), share: share(a, curTotals.expenses) };
    });

    // Unusual rises: a head up by half or more on the previous period (and by at least Rs 1,000),
    // or a month more than 1.5× the average of the three months before it.
    const unusual: Array<{ code: string; name: string; reason: string; amount: string; compareWith: string }> = [];
    for (const h of cur.heads) {
      const a = curMap.get(h.code) ?? 0;
      const b = prevMap.get(h.code) ?? 0;
      if (a - b >= 100_000 && (b === 0 ? a >= 500_000 : a >= b * 1.5)) {
        unusual.push({ code: h.code, name: h.name, amount: money(a), compareWith: money(b), reason: b === 0 ? "New this period: nothing was spent on it in the previous period" : `Up ${pctChange(a, b)}% on the previous period` });
      }
    }
    for (let i = 3; i < months.length; i++) {
      for (const h of cur.heads) {
        const v = trend.byBucket.get(months[i]!.key)?.get(h.code) ?? 0;
        const avg = [1, 2, 3].reduce((s, k) => s + (trend.byBucket.get(months[i - k]!.key)?.get(h.code) ?? 0), 0) / 3;
        if (avg > 0 && v > avg * 1.5 && v - avg >= 100_000 && !unusual.some((u) => u.code === h.code && u.reason.includes(monthLong(months[i]!.key)))) {
          unusual.push({ code: h.code, name: h.name, amount: money(v), compareWith: money(Math.round(avg)), reason: `${monthLong(months[i]!.key)}: more than 1.5× the average of the three months before` });
        }
      }
    }

    return {
      range,
      previous: prev,
      totals: {
        expenses: money(curTotals.expenses),
        previous: money(prevTotals.expenses),
        change: pctChange(curTotals.expenses, prevTotals.expenses),
        operating: money(curTotals.operatingExpenses),
        staffBenefits: money(curTotals.staffBenefits),
        revenue: money(curTotals.revenue),
        expenseToRevenue: share(curTotals.expenses, curTotals.revenue),
      },
      /** Money out that is NOT an expense, kept apart on purpose. */
      notExpenses: {
        ownerDrawings: money(curTotals.ownerDrawings),
        employeeAdvancesGiven: money(curTotals.advancesGiven),
        employeeAdvancesRepaid: money(curTotals.advancesRepaid),
      },
      heads: heads.sort((a, b) => p(b.amount) - p(a.amount)),
      trend: months.map((m) => {
        const row: Record<string, string> = { month: m.key, total: money((trendFlows.get(m.key) ?? emptyFlows()).expenses), revenue: money((trendFlows.get(m.key) ?? emptyFlows()).revenue) };
        for (const h of trend.heads) row[h.code] = money(trend.byBucket.get(m.key)?.get(h.code) ?? 0);
        return row;
      }),
      headNames: Object.fromEntries(cur.heads.map((h) => [h.code, h.name])),
      unusual,
      notTracked: [
        { name: "Employee salaries", detail: "Salaries are not recorded in the app. Only advances, Eidi, bonuses and gifts are." },
        { name: "Raw materials / stock purchases", detail: "Purchases from suppliers are not recorded, so the cost of iron and hardware bought is missing." },
        { name: "Machine maintenance", detail: "There is no separate head; it is recorded under “Repairs & Maintenance” together with other repairs." },
      ],
    };
  }

  // ───────────────────────────── Cash flow ─────────────────────────────

  async cashflow(query: unknown) {
    const q = parse(cashFlowSchema, query);
    const range = { from: q.from, to: q.to };
    let g = q.granularity as Granularity;
    // Keep the table readable: very long ranges get coarser buckets.
    if (g === "day" && daysBetween(q.from, q.to) > 92) g = "week";
    if (g === "week" && daysBetween(q.from, q.to) > 731) g = "month";
    const scope = sql.raw(q.scope === "cash" ? `a.money_kind = 'CASH'` : `a.money_kind is not null`);

    const [opening] = (
      await this.db.execute<{ b: string }>(sql`
      select coalesce(sum(jl.debit - jl.credit), 0)::numeric(18,2)::text as b
      from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id
      where ${scope} and je.entry_date < ${q.from}::date`)
    ).rows;
    const lines = (
      await this.db.execute<{ d: string; debit: string; credit: string; st: string; co_kind: string | null; co_status: string | null; et_type: string | null }>(sql`
      select je.entry_date::text as d, jl.debit::text, jl.credit::text, je.source_type as st, co.kind as co_kind, co.status as co_status, et.type as et_type
      from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id
      left join cash_outs co on je.source_type = 'CASH_OUT' and co.id = je.source_id
      left join employee_transactions et on je.source_type = 'EMPLOYEE_TX' and et.id = je.source_id
      where ${scope} and je.entry_date between ${q.from}::date and ${q.to}::date`)
    ).rows;

    type Cat = { id: string; label: string; direction: "in" | "out"; amount: number };
    const cats: Record<string, Cat> = {
      collections: { id: "collections", label: "Customer payments received", direction: "in", amount: 0 },
      repayments: { id: "repayments", label: "Staff advance repayments", direction: "in", amount: 0 },
      transfersIn: { id: "transfersIn", label: "Moved in from bank / wallet", direction: "in", amount: 0 },
      otherIn: { id: "otherIn", label: "Other money in", direction: "in", amount: 0 },
      expenses: { id: "expenses", label: "Shop expenses paid", direction: "out", amount: 0 },
      staffBenefits: { id: "staffBenefits", label: "Staff Eidi, bonuses & gifts", direction: "out", amount: 0 },
      advances: { id: "advances", label: "Staff advances given", direction: "out", amount: 0 },
      drawings: { id: "drawings", label: "Owner took cash", direction: "out", amount: 0 },
      transfersOut: { id: "transfersOut", label: "Moved out to bank / wallet", direction: "out", amount: 0 },
      otherOut: { id: "otherOut", label: "Other money out", direction: "out", amount: 0 },
    };
    const buckets = new Map<string, { inflow: number; outflow: number }>();
    let internal = 0;
    for (const l of lines) {
      const net = p(l.debit) - p(l.credit);
      let cat: string;
      if (l.st === "PAYMENT") cat = "collections";
      else if (l.st === "EMPLOYEE_TX") cat = l.et_type === "REPAYMENT" ? "repayments" : EMPLOYEE_ADVANCE_TYPES.includes(l.et_type ?? "") ? "advances" : "staffBenefits";
      else if (l.st === "CASH_OUT" && l.co_kind === "EXPENSE") cat = "expenses";
      else if (l.st === "CASH_OUT" && l.co_kind === "OWNER_DRAWING") cat = "drawings";
      else if (l.st === "CASH_OUT" && l.co_kind === "TRANSFER") {
        // A cancelled move and its cancellation fall on the same date and cancel out.
        if (l.co_status === "CANCELLED") continue;
        if (q.scope === "all") {
          // Both sides are the shop's own money: not money in or out of the business.
          if (net > 0) internal += net;
          continue;
        }
        cat = net >= 0 ? "transfersIn" : "transfersOut";
      } else cat = net >= 0 ? "otherIn" : "otherOut";
      const c = cats[cat]!;
      const signed = c.direction === "in" ? net : -net;
      c.amount += signed;
      const k = bucketOf(l.d, g);
      const b = buckets.get(k) ?? { inflow: 0, outflow: 0 };
      if (c.direction === "in") b.inflow += signed;
      else b.outflow += signed;
      buckets.set(k, b);
    }
    const inflow = Object.values(cats).filter((c) => c.direction === "in").reduce((s, c) => s + c.amount, 0);
    const outflow = Object.values(cats).filter((c) => c.direction === "out").reduce((s, c) => s + c.amount, 0);
    const openingP = p(opening?.b);
    const [closing] = (
      await this.db.execute<{ b: string }>(sql`
      select coalesce(sum(jl.debit - jl.credit), 0)::numeric(18,2)::text as b
      from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id
      where ${scope} and je.entry_date <= ${q.to}::date`)
    ).rows;
    const closingP = p(closing?.b);

    let running = openingP;
    const series = bucketsBetween(q.from, q.to, g).map((b) => {
      const v = buckets.get(b.key) ?? { inflow: 0, outflow: 0 };
      const open = running;
      running += v.inflow - v.outflow;
      return { key: b.key, from: b.from, to: b.to, opening: money(open), inflow: money(v.inflow), outflow: money(v.outflow), net: money(v.inflow - v.outflow), closing: money(running) };
    });

    const flows = await this.totals(range);
    return {
      range,
      scope: q.scope,
      granularity: g,
      opening: money(openingP),
      inflow: money(inflow),
      outflow: money(outflow),
      net: money(inflow - outflow),
      closing: money(closingP),
      /** opening + in − out must equal the closing balance from the ledger; 0.00 when the books agree. */
      checkDifference: money(closingP - (openingP + inflow - outflow)),
      movedBetweenOwnAccounts: money(internal),
      categories: Object.values(cats).map((c) => ({ id: c.id, label: c.label, direction: c.direction, amount: money(c.amount) })),
      series,
      /** Profit vs cash, side by side, so the difference is visible. */
      versusProfit: {
        revenue: money(flows.revenue),
        expenses: money(flows.expenses),
        surplusBeforeCost: money(flows.revenue - flows.expenses),
        netCashMovement: money(inflow - outflow),
        receivableChange: money(flows.billed - flows.collected),
      },
    };
  }

  // ───────────────────────────── Employees ─────────────────────────────

  async employees(query: unknown) {
    const range = parse(rangeSchema, query);
    const [flows, snaps] = await Promise.all([this.totals(range), this.snapshots([range.to, addDays(range.from, -1)])]);
    const rows = (
      await this.db.execute<Record<string, string>>(sql`
      select e.id, e.code, e.full_name as name, e.designation, e.status,
        coalesce(sum(t.amount) filter (where t.category = 'RECOVERABLE' and t.tx_date between ${range.from}::date and ${range.to}::date), 0)::numeric(18,2)::text as given,
        coalesce(sum(t.amount) filter (where t.category = 'REPAYMENT' and t.tx_date between ${range.from}::date and ${range.to}::date), 0)::numeric(18,2)::text as repaid,
        coalesce(sum(t.amount) filter (where t.type = 'EIDI' and t.tx_date between ${range.from}::date and ${range.to}::date), 0)::numeric(18,2)::text as eidi,
        coalesce(sum(t.amount) filter (where t.category = 'NON_RECOVERABLE' and t.type <> 'EIDI' and t.tx_date between ${range.from}::date and ${range.to}::date), 0)::numeric(18,2)::text as other_benefits,
        coalesce(sum(case when t.category = 'RECOVERABLE' then t.amount when t.category = 'REPAYMENT' then -t.amount else 0 end) filter (where t.tx_date <= ${range.to}::date), 0)::numeric(18,2)::text as outstanding,
        max(t.tx_date) filter (where t.category = 'REPAYMENT')::text as last_repayment
      from employees e
      left join employee_transactions t on t.employee_id = e.id and t.status = 'POSTED'
      group by e.id
      order by e.full_name`)
    ).rows;
    const history = (
      await this.db.execute<{ id: string; number: string; date: string; employee: string; employee_id: string; type: string; amount: string; method: string }>(sql`
      select t.id, t.number, t.tx_date::text as date, e.full_name as employee, e.id as employee_id, t.type, t.amount::text as amount, t.method
      from employee_transactions t join employees e on e.id = t.employee_id
      where t.status = 'POSTED' and t.tx_date between ${range.from}::date and ${range.to}::date
      order by t.tx_date desc, t.number desc limit 200`)
    ).rows;
    const byType = new Map<string, number>();
    for (const h of history) byType.set(h.type, (byType.get(h.type) ?? 0) + p(h.amount));
    return {
      range,
      totals: {
        advancesGiven: money(flows.advancesGiven),
        advancesRepaid: money(flows.advancesRepaid),
        benefits: money(flows.staffBenefits),
        outstandingStart: money(snaps.get(addDays(range.from, -1))!.employeeAdvances),
        outstandingEnd: money(snaps.get(range.to)!.employeeAdvances),
        salaries: null as string | null,
      },
      byType: [...byType].map(([type, amount]) => ({ type, label: TYPE_LABELS[type] ?? type, amount: money(amount) })).sort((a, b) => p(b.amount) - p(a.amount)),
      employees: rows.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        designation: r.designation ?? null,
        status: r.status,
        advancesGiven: r.given,
        repaid: r.repaid,
        eidi: r.eidi,
        otherBenefits: r.other_benefits,
        outstanding: r.outstanding,
        lastRepayment: r.last_repayment ?? null,
      })),
      history: history.map((h) => ({ ...h, label: TYPE_LABELS[h.type] ?? h.type })),
    };
  }

  // ───────────────────────────── Insights and gaps ─────────────────────────────

  private insights(x: {
    range: Range;
    prev: Range;
    cur: Flows;
    before: Flows;
    end: Snapshot;
    start: Snapshot;
    prevEnd: Snapshot;
    trend: Array<{ key: string; f: Flows; owed: number }>;
    customers: Awaited<ReturnType<FinancialReportService["customerRows"]>>;
    typeRevenue: Map<string, number>;
    typeRevenuePrev: Map<string, number>;
    today: string;
  }): Insight[] {
    const out: Insight[] = [];
    const { cur, before } = x;
    const rs = (paisa: number) => `Rs ${Math.round(paisa / 100).toLocaleString("en-US")}`;
    const pct = (v: number | null) => (v === null ? "" : `${Math.abs(v).toFixed(1)}%`);

    if (cur.revenue === 0 && cur.collected === 0 && cur.expenses === 0) {
      out.push({ id: "empty", tone: "neutral", title: "Nothing recorded in this period", detail: "No bills, payments or expenses fall in the selected dates. Choose another period." });
      return out;
    }

    const rev = pctChange(cur.revenue, before.revenue);
    if (rev !== null && before.revenue > 0 && Math.abs(rev) >= 5) {
      out.push({
        id: "revenue-change",
        tone: rev > 0 ? "good" : "bad",
        title: `Revenue ${rev > 0 ? "up" : "down"} ${pct(rev)} on the previous period`,
        detail: `${rs(cur.revenue)} this period against ${rs(before.revenue)} in ${span(x.prev)}.`,
      });
    } else if (before.revenue === 0 && cur.revenue > 0) {
      out.push({ id: "revenue-new", tone: "neutral", title: "No revenue to compare with", detail: `Nothing was billed in the previous period (${span(x.prev)}), so there is no growth figure yet.` });
    }

    const col = pctChange(cur.collected, before.collected);
    if (col !== null && before.collected > 0 && Math.abs(col) >= 10) {
      out.push({ id: "collections-change", tone: col > 0 ? "good" : "bad", title: `Collections ${col > 0 ? "up" : "down"} ${pct(col)} on the previous period`, detail: `${rs(cur.collected)} received from customers against ${rs(before.collected)}.` });
    }

    if (cur.billed > 0 && cur.collected < cur.billed * 0.8) {
      out.push({
        id: "collections-behind",
        tone: "warning",
        title: `Only ${share(cur.collected, cur.billed)}% of the period's billing was collected`,
        detail: `${rs(cur.billed)} was billed and ${rs(cur.collected)} received, so customers' balances grew. What customers owe went from ${rs(x.start.receivable)} to ${rs(x.end.receivable)}.`,
      });
    }

    const exp = pctChange(cur.expenses, before.expenses);
    if (exp !== null && before.expenses > 0 && rev !== null && exp > rev + 5 && exp > 0) {
      out.push({ id: "expenses-faster", tone: "bad", title: "Expenses grew faster than revenue", detail: `Expenses ${exp > 0 ? "rose" : "fell"} ${pct(exp)} while revenue ${rev >= 0 ? "rose" : "fell"} ${pct(rev)}.` });
    }

    // Receivables rising three month-ends in a row.
    const owed = x.trend.map((t) => t.owed);
    if (owed.length >= 4) {
      const last = owed.slice(-4);
      if (last[1]! > last[0]! && last[2]! > last[1]! && last[3]! > last[2]!) {
        out.push({ id: "receivables-rising", tone: "warning", title: "What customers owe has risen for three months running", detail: `From ${rs(last[0]!)} to ${rs(last[3]!)} at the latest month end.` });
      }
    }

    // Surplus margin falling three months running (months with revenue only).
    const margins = x.trend.filter((t) => t.f.revenue > 0).map((t) => ({ key: t.key, m: (t.f.revenue - t.f.expenses) / t.f.revenue }));
    if (margins.length >= 4) {
      const l = margins.slice(-4);
      if (l[1]!.m < l[0]!.m && l[2]!.m < l[1]!.m && l[3]!.m < l[2]!.m) {
        out.push({ id: "margin-falling", tone: "bad", title: "The share of revenue left after expenses fell three months running", detail: `From ${(l[0]!.m * 100).toFixed(1)}% in ${monthLong(l[0]!.key)} to ${(l[3]!.m * 100).toFixed(1)}% in ${monthLong(l[3]!.key)}. (Before the cost of goods, which isn't recorded.)` });
      }
    }

    // Customer concentration.
    const billedTotal = x.customers.reduce((s, c) => s + c.billed, 0);
    const top = x.customers.filter((c) => !c.isWalkIn).sort((a, b) => b.billed - a.billed)[0];
    if (top && billedTotal > 0 && top.billed / billedTotal >= 0.25) {
      out.push({ id: "concentration", tone: "warning", title: `${top.name} brought ${share(top.billed, billedTotal)}% of the period's billing`, detail: `${rs(top.billed)} of ${rs(billedTotal)}. Depending heavily on one customer is a risk if they slow down or stop paying.` });
    }
    const topOwing = x.customers.filter((c) => !c.isWalkIn && c.balanceEnd > 0).sort((a, b) => b.balanceEnd - a.balanceEnd)[0];
    if (topOwing && x.end.receivable > 0 && topOwing.balanceEnd / x.end.receivable >= 0.3) {
      out.push({ id: "owing-concentration", tone: "warning", title: `${topOwing.name} owes ${share(topOwing.balanceEnd, x.end.receivable)}% of all money due to the shop`, detail: `${rs(topOwing.balanceEnd)} of ${rs(x.end.receivable)} owed by customers at ${day(x.range.to)}.` });
    }

    // Customer types growing fast (e.g. trailer body makers).
    for (const [t, amount] of x.typeRevenue) {
      const prevAmt = x.typeRevenuePrev.get(t) ?? 0;
      const ch = pctChange(amount, prevAmt);
      if (t !== "WALK_IN" && prevAmt > 0 && ch !== null && ch >= 25 && amount >= 1_000_000) {
        out.push({ id: `type-${t}`, tone: "good", title: `${PARTY_TYPE_LABELS[t] ?? t} customers billed ${pct(ch)} more`, detail: `${rs(amount)} this period against ${rs(prevAmt)} before.` });
      }
    }

    // Best month of its year.
    const lastMonth = x.trend.at(-1);
    if (lastMonth && lastMonth.f.revenue > 0) {
      const year = lastMonth.key.slice(0, 4);
      const sameYear = x.trend.filter((t) => t.key.startsWith(year));
      if (sameYear.length > 1 && sameYear.every((t) => t.f.revenue <= lastMonth.f.revenue)) {
        out.push({ id: "best-month", tone: "good", title: `${monthLong(lastMonth.key)} is the highest-revenue month of ${year} so far`, detail: `${rs(lastMonth.f.revenue)} of revenue.` });
      }
    }

    if (x.end.employeeAdvances > 0 && x.end.employeeAdvances > x.start.employeeAdvances) {
      out.push({ id: "advances-up", tone: "warning", title: "Staff owe the shop more than at the start of the period", detail: `Outstanding staff advances went from ${rs(x.start.employeeAdvances)} to ${rs(x.end.employeeAdvances)}.` });
    }
    if (cur.ownerDrawings > 0 && cur.revenue > 0 && cur.ownerDrawings > (cur.revenue - cur.expenses) && cur.revenue - cur.expenses > 0) {
      out.push({ id: "drawings", tone: "warning", title: "The owner took out more than revenue left after expenses", detail: `${rs(cur.ownerDrawings)} taken against ${rs(cur.revenue - cur.expenses)} left after recorded expenses (before the cost of goods).` });
    }
    if (out.length === 0) out.push({ id: "steady", tone: "neutral", title: "No large changes", detail: "Revenue, collections and expenses moved by less than the thresholds that would make them worth flagging." });
    return out;
  }

  private async dataGaps(range: Range, cur: Flows): Promise<DataGap[]> {
    const gaps: DataGap[] = [
      {
        id: "cost-of-goods",
        title: "Cost of goods sold is not recorded",
        detail: "Purchases of iron and hardware (and their prices) are not entered in the app, and items have no cost price. Without them, gross profit, net profit, margins per item and loss-making items can't be worked out. Record purchases (supplier bills) or at least a cost rate per item to unlock profit.",
        affects: ["Gross profit", "Net profit", "Profit margin", "Most profitable items"],
      },
      {
        id: "salaries",
        title: "Salaries are not recorded",
        detail: "The staff register holds advances, Eidi, bonuses and gifts, but not monthly salaries. Running costs are understated until salaries are recorded (e.g. as an expense head in the Daily Cash Book).",
        affects: ["Expenses", "Net profit"],
      },
      {
        id: "suppliers",
        title: "Supplier payments are not recorded",
        detail: "Money paid to suppliers isn't entered, so cash paid out for stock is missing from the cash flow, and what the shop owes suppliers is unknown.",
        affects: ["Cash flow", "Net profit"],
      },
      {
        id: "categories",
        title: "Sales categories (CNC laser cutting, trailer body parts, iron sheets) are not recorded",
        detail: "Bills record items or free text, not a business category. Revenue is broken down by item and by customer type (e.g. trailer body makers) instead. Adding a category to each item would allow a true category breakdown.",
        affects: ["Revenue by category"],
      },
    ];
    const [terms] = (await this.db.execute<{ n: string }>(sql`select count(*)::text as n from customer_profiles cp join parties pa on pa.id = cp.party_id where not pa.is_walk_in and cp.payment_terms_days > 0`)).rows;
    if (Number(terms?.n ?? 0) === 0) {
      gaps.push({ id: "terms", title: "No payment terms are set for customers", detail: "Without a due date, a bill can't be called overdue. Bills are aged by how long they have been pending instead.", affects: ["Overdue balances"] });
    }
    gaps.push({
      id: "opening-cash",
      title: "Opening cash and bank balances are not recorded",
      detail: "Cash and bank figures start from zero on the day the app was first used. Money that was already in the drawer or bank then is not included, so balances are only movements since go-live.",
      affects: ["Cash in hand", "Cash flow opening balance"],
    });
    if (cur.revenue > 0 && cur.expenses === 0) {
      gaps.push({ id: "no-expenses", title: "No expenses recorded in this period", detail: "Bills were recorded but no expenses were. If the shop paid rent, electricity or other costs, enter them in the Daily Cash Book so the figures reflect them.", affects: ["Expenses", "Surplus before cost of goods"] });
    }
    const first = await this.firstRecordDate();
    if (first && range.from < first) {
      gaps.push({ id: "before-records", title: `Records start on ${day(first)}`, detail: "Anything before this date is in the paper registers, not the app. Zero before it means “not recorded”, not “no business”.", affects: ["Comparisons with earlier periods"] });
    }
    return gaps;
  }
}

@Controller("reports/financial")
export class FinancialReportController {
  constructor(private readonly reports: FinancialReportService) {}

  @RequirePermission("accounts.view")
  @Get("overview")
  overview(@Query() q: unknown) {
    return this.reports.overview(q);
  }

  @RequirePermission("accounts.view")
  @Get("monthly")
  monthly(@Query() q: unknown) {
    return this.reports.monthly(q);
  }

  @RequirePermission("accounts.view")
  @Get("yearly")
  yearly() {
    return this.reports.yearly();
  }

  @RequirePermission("accounts.view")
  @Get("revenue")
  revenue(@Query() q: unknown) {
    return this.reports.revenue(q);
  }

  @RequirePermission("accounts.view")
  @Get("customers")
  customers(@Query() q: unknown) {
    return this.reports.customers(q);
  }

  @RequirePermission("accounts.view")
  @Get("customers/:id")
  customer(@Param("id") id: string, @Query() q: unknown) {
    return this.reports.customer(parse(uuidSchema, id), q);
  }

  @RequirePermission("accounts.view")
  @Get("expenses")
  expenses(@Query() q: unknown) {
    return this.reports.expenses(q);
  }

  @RequirePermission("accounts.view")
  @Get("cashflow")
  cashflow(@Query() q: unknown) {
    return this.reports.cashflow(q);
  }

  /** Staff figures need both financial access and the staff register. */
  @RequirePermission("employees.view")
  @Get("employees")
  employees(@Query() q: unknown, @Req() req: AuthedRequest) {
    if (!req.user?.permissions.includes("accounts.view")) throw new AppError(403, "FORBIDDEN", "You do not have permission for this action");
    return this.reports.employees(q);
  }
}

