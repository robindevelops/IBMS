import { Controller, Get, Injectable, Query } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db } from "../../platform/database/database.module.js";
import { parse } from "../../platform/http/errors.js";
import { RequirePermission } from "../../platform/iam/auth.js";
import { ACCOUNT } from "../ledger/ledger.js";
import { isoDateSchema } from "../parties/customers.js";

/**
 * Dashboard figures, all read from the journal so they always agree with the khata:
 * - billed   = bills posted to customer receivables, net of cancellations
 * - revenue  = income accounts (sales + other income − discounts)
 * - received = money that came into cash, bank and wallet accounts from customer payments, net of reversals
 */
@Injectable()
export class DashboardService {
  constructor(@InjectDb() private readonly db: Db) {}

  async summary(query: unknown) {
    const { today: asked } = parse(z.object({ today: isoDateSchema.optional() }), query);
    const [{ today } = { today: "" }] = (await this.db.execute<{ today: string }>(sql`select coalesce(${asked ?? null}::date, (now() at time zone 'Asia/Karachi')::date)::text as today`)).rows;

    const periods = await this.db.execute<{ period: string; billed: string; bill_count: string; revenue: string; received: string }>(sql`
      with bounds(period, d_from, d_to) as (values
        ('today', ${today}::date, ${today}::date),
        ('month', date_trunc('month', ${today}::date)::date, ${today}::date),
        ('year', date_trunc('year', ${today}::date)::date, ${today}::date),
        ('all', '1900-01-01'::date, ${today}::date)),
      lines as (
        select je.entry_date, je.source_type, a.code, a.type, a.money_kind, jl.debit, jl.credit
        from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id)
      select b.period,
        coalesce(sum(l.debit - l.credit) filter (where l.source_type = 'SALES_INVOICE' and l.code = ${ACCOUNT.RECEIVABLE}), 0)::numeric(18,2) as billed,
        (select count(*) from sales_invoices si where si.status = 'POSTED' and si.invoice_date between b.d_from and b.d_to) as bill_count,
        coalesce(sum(l.credit - l.debit) filter (where l.type = 'INCOME'), 0)::numeric(18,2) as revenue,
        coalesce(sum(l.debit - l.credit) filter (where l.source_type = 'PAYMENT' and l.money_kind is not null), 0)::numeric(18,2) as received
      from bounds b left join lines l on l.entry_date between b.d_from and b.d_to
      group by b.period, b.d_from, b.d_to`);

    const monthly = await this.db.execute<{ month: string; billed: string; revenue: string; received: string }>(sql`
      with months as (select generate_series(date_trunc('month', ${today}::date) - interval '11 months', date_trunc('month', ${today}::date), interval '1 month')::date as m),
      lines as (
        select date_trunc('month', je.entry_date)::date as m, je.source_type, a.code, a.type, a.money_kind, jl.debit, jl.credit
        from journal_lines jl join journal_entries je on je.id = jl.entry_id join accounts a on a.id = jl.account_id
        where je.entry_date <= ${today}::date)
      select to_char(months.m, 'YYYY-MM') as month,
        coalesce(sum(l.debit - l.credit) filter (where l.source_type = 'SALES_INVOICE' and l.code = ${ACCOUNT.RECEIVABLE}), 0)::numeric(18,2) as billed,
        coalesce(sum(l.credit - l.debit) filter (where l.type = 'INCOME'), 0)::numeric(18,2) as revenue,
        coalesce(sum(l.debit - l.credit) filter (where l.source_type = 'PAYMENT' and l.money_kind is not null), 0)::numeric(18,2) as received
      from months left join lines l on l.m = months.m
      group by months.m order by months.m`);

    const balances = sql`
      select p.id, p.code, p.name, p.business_name, coalesce(sum(jl.debit - jl.credit), 0)::numeric(18,2) as balance
      from parties p
      left join journal_lines jl on jl.party_id = p.id and jl.account_id = (select id from accounts where code = ${ACCOUNT.RECEIVABLE})
      where not p.is_walk_in
      group by p.id`;
    const [recv] = (
      await this.db.execute<{ owed: string; owing: string; advances: string }>(sql`
      select coalesce(sum(balance) filter (where balance > 0), 0)::numeric(18,2) as owed,
             count(*) filter (where balance > 0) as owing,
             coalesce(-sum(balance) filter (where balance < 0), 0)::numeric(18,2) as advances
      from (${balances}) x`)
    ).rows;
    const [onBills] = (
      await this.db.execute<{ pending: string; bills: string }>(sql`
      select coalesce(sum(outstanding), 0)::numeric(18,2) as pending, count(*) filter (where outstanding > 0) as bills from v_sales_invoice_balances`)
    ).rows;
    const topOwing = await this.db.execute<{ id: string; code: string; name: string; business_name: string | null; balance: string }>(sql`
      select * from (${balances}) x where balance > 0 order by balance desc, name limit 7`);
    const latest = await this.db.execute<{ id: string; number: string; book_ref: string | null; invoice_date: string; customer_name: string; grand_total: string; outstanding: string; payment_state: string }>(sql`
      select si.id, si.number, si.book_ref, si.invoice_date::text, si.customer_name_snapshot as customer_name, si.grand_total, b.outstanding, b.payment_state
      from sales_invoices si join v_sales_invoice_balances b on b.id = si.id
      order by si.invoice_date desc, si.number desc limit 7`);

    const byPeriod = Object.fromEntries(periods.rows.map((r) => [r.period, { billed: r.billed, billCount: Number(r.bill_count), revenue: r.revenue, received: r.received }]));
    return {
      today,
      periods: byPeriod,
      monthly: monthly.rows,
      receivables: {
        owed: recv?.owed ?? "0.00",
        owingCustomers: Number(recv?.owing ?? 0),
        advances: recv?.advances ?? "0.00",
        pendingOnBills: onBills?.pending ?? "0.00",
        pendingBills: Number(onBills?.bills ?? 0),
      },
      topOwing: topOwing.rows.map((r) => ({ id: r.id, code: r.code, name: r.business_name ?? r.name, balance: r.balance })),
      latestBills: latest.rows.map((r) => ({ id: r.id, number: r.number, bookRef: r.book_ref, date: r.invoice_date, customerName: r.customer_name, total: r.grand_total, pending: r.outstanding, paymentState: r.payment_state })),
    };
  }
}

@Controller("reports")
export class ReportsController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Financial figures are limited to roles that may view accounts (not counter staff). */
  @RequirePermission("accounts.view")
  @Get("dashboard")
  summary(@Query() query: unknown) {
    return this.dashboard.summary(query);
  }
}
