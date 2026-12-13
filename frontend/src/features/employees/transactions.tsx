"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DataTable, type Column } from "@/components/shared/data-table";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { SectionCard } from "@/components/shared/misc";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { rs } from "@/lib/api/money";
import { useApi } from "@/lib/api/use-api";
import { METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@/lib/api/types";
import { formatDate } from "@/lib/domain/format";
import { Loaded, todayPK } from "@/features/record-book/common";
import { CategoryBadge, SignedMark } from "./employees";
import { TX_LABELS, type EmployeeListItem, type EmployeeTx, type EmployeeTxType } from "./shared";

const ALL = "all";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface TxList {
  transactions: EmployeeTx[];
  total: number;
  totals: { advances: string; repayments: string; eidi: string; bonus: string; other: string; count: number };
}

/** Every employee transaction, filtered by employee, type, dates and method, with totals; plus the monthly report. */
export function EmployeeTransactionsView() {
  const today = todayPK();
  const [range, setRange] = useDateFilter("this_year", today);
  const [employeeId, setEmployeeId] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [method, setMethod] = useState(ALL);
  const employees = useApi<{ employees: EmployeeListItem[] }>("/employees");
  const params = new URLSearchParams({ from: range.range.from, to: range.range.to, limit: "2000" });
  if (employeeId !== ALL) params.set("employeeId", employeeId);
  if (type !== ALL) params.set("type", type);
  if (method !== ALL) params.set("method", method);
  const state = useApi<TxList>(`/employee-transactions?${params}`);
  const empName = employees.data?.employees.find((e) => e.id === employeeId)?.fullName;

  const columns: Column<EmployeeTx>[] = [
    { id: "date", header: "Date", cell: (x) => <div><div>{formatDate(x.date)}</div><div className="num text-xs text-muted-foreground">{x.number}</div></div>, sortValue: (x) => `${x.date} ${x.createdAt}`, exportValue: (x) => x.date },
    { id: "number", header: "No.", cell: (x) => x.number, exportValue: (x) => x.number, className: "hidden", headerClassName: "hidden" },
    { id: "employee", header: "Employee", cell: (x) => <span className="font-medium">{x.employeeName}</span>, sortValue: (x) => x.employeeName },
    { id: "type", header: "Type", cell: (x) => <CategoryBadge type={x.type} />, sortValue: (x) => x.type, exportValue: (x) => TX_LABELS[x.type] },
    { id: "desc", header: "Description", cell: (x) => <div className="max-w-[240px] truncate" dir="auto">{x.description}</div>, sortValue: (x) => x.description, hideBelow: "lg" },
    { id: "method", header: "Method", cell: (x) => <span className="text-xs">{METHOD_LABELS[x.method]}</span>, sortValue: (x) => x.method, exportValue: (x) => METHOD_LABELS[x.method], hideBelow: "md" },
    { id: "by", header: "Recorded by", cell: (x) => <span className="text-xs">{x.recordedBy}</span>, sortValue: (x) => x.recordedBy, hideBelow: "xl" },
    { id: "sign", header: "Signature", cell: (x) => (x.status === "REVERSED" ? <span className="text-xs text-destructive">Reversed</span> : <SignedMark signed={x.signed} />), sortValue: (x) => (x.signed ? 1 : 0), exportValue: (x) => (x.status === "REVERSED" ? "Reversed" : x.signed ? "Signed" : "Not signed"), hideBelow: "sm" },
    { id: "amount", header: "Amount", cell: (x) => <Money value={rs(x.amount)} className={x.status === "REVERSED" ? "text-muted-foreground line-through" : "font-semibold"} />, sortValue: (x) => rs(x.amount), exportValue: (x) => x.amount, align: "right" },
  ];

  return (
    <>
      <PageHeader
        title="Employee transactions"
        breadcrumbs={[{ label: "Staff", href: "/staff" }, { label: "Transactions" }]}
        description="Advances, repayments, Eidi and bonuses for all staff. Filter, export to Excel (CSV) or print."
        actions={<Button variant="outline" size="sm" className="h-8 no-print" onClick={() => window.print()}><Printer /> Print</Button>}
      />
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <DateRangePicker value={range} onChange={setRange} today={today} />
        <Select value={employeeId} onValueChange={setEmployeeId}>
          <SelectTrigger aria-label="Employee" className="h-9 w-full sm:w-[200px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All employees</SelectItem>
            {(employees.data?.employees ?? []).map((e) => <SelectItem key={e.id} value={e.id}>{e.fullName}{e.status === "INACTIVE" ? " (inactive)" : ""}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger aria-label="Type" className="h-9 w-full sm:w-[180px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All types</SelectItem>
            {(Object.keys(TX_LABELS) as EmployeeTxType[]).map((t) => <SelectItem key={t} value={t}>{TX_LABELS[t]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={method} onValueChange={setMethod}>
          <SelectTrigger aria-label="Payment method" className="h-9 w-full sm:w-[170px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All methods</SelectItem>
            {PAYMENT_METHODS.map((m) => <SelectItem key={m} value={m}>{METHOD_LABELS[m as PaymentMethod]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="print-area space-y-4">
        <div className="hidden print:block">
          <div className="text-lg font-bold">Ittehad Iron &amp; Hardware Store · Employee transactions</div>
          <div className="text-sm">
            {formatDate(range.range.from)} – {formatDate(range.range.to)}
            {empName ? ` · ${empName}` : ""}
            {type !== ALL ? ` · ${TX_LABELS[type as EmployeeTxType]}` : ""}
            {method !== ALL ? ` · ${METHOD_LABELS[method as PaymentMethod]}` : ""}
          </div>
        </div>
        <Loaded state={state}>
          {(d) => (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <StatCard label="Advances given" value={<Money value={rs(d.totals.advances)} decimals={0} />} hint="To be returned" />
                <StatCard label="Repaid" value={<Money value={rs(d.totals.repayments)} decimals={0} />} />
                <StatCard label="Eidi" value={<Money value={rs(d.totals.eidi)} decimals={0} />} hint="Not returned" />
                <StatCard label="Bonus" value={<Money value={rs(d.totals.bonus)} decimals={0} />} hint="Not returned" />
                <StatCard label="Other help & gifts" value={<Money value={rs(d.totals.other)} decimals={0} />} hint={`${d.totals.count} entries (reversed ones not counted)`} />
              </div>
              <SectionCard title={`${d.total} ${d.total === 1 ? "transaction" : "transactions"}`}>
                <DataTable
                  data={d.transactions}
                  columns={columns}
                  getRowId={(x) => x.id}
                  searchText={(x) => `${x.number} ${x.employeeName} ${x.description}`}
                  defaultSort={{ id: "date", desc: true }}
                  rowHref={(x) => `/staff/transactions/${x.id}`}
                  rowClassName={(x) => (x.status === "REVERSED" ? "opacity-60" : undefined)}
                  exportFileName={`employee-transactions-${range.range.from}-to-${range.range.to}`}
                  pageSize={50}
                  emptyTitle="No transactions match"
                  dense
                />
              </SectionCard>
            </>
          )}
        </Loaded>
        <MonthlyReport />
      </div>
    </>
  );
}

interface Report {
  year: number;
  years: number[];
  months: Array<{ month: number; advances: string; repayments: string; eidi: string; bonus: string; other: string; count: number }>;
}

function MonthlyReport() {
  const [year, setYear] = useState<number | null>(null);
  const state = useApi<Report>(`/employees/report${year ? `?year=${year}` : ""}`);
  return (
    <Loaded state={state}>
      {(r) => {
        const sum = (k: "advances" | "repayments" | "eidi" | "bonus" | "other") => r.months.reduce((s, m) => s + rs(m[k]), 0);
        const years = Array.from(new Set([r.year, ...r.years])).sort((a, b) => b - a);
        return (
          <SectionCard
            title={`Month by month, ${r.year}`}
            description="Reversed entries are left out. The yearly total is the last row."
            action={
              <Select value={String(r.year)} onValueChange={(v) => setYear(Number(v))}>
                <SelectTrigger aria-label="Year" className="no-print h-8 w-[110px]"><SelectValue /></SelectTrigger>
                <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
              </Select>
            }
          >
            <div className="-mx-1 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-end">Advances</TableHead>
                    <TableHead className="text-end">Repaid</TableHead>
                    <TableHead className="text-end">Eidi</TableHead>
                    <TableHead className="text-end">Bonus</TableHead>
                    <TableHead className="text-end">Other</TableHead>
                    <TableHead className="text-end">Entries</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.months.map((m) => (
                    <TableRow key={m.month} className={m.count === 0 ? "text-muted-foreground" : undefined}>
                      <TableCell>{MONTHS[m.month - 1]}</TableCell>
                      <TableCell className="text-end"><Money value={rs(m.advances)} hideZero /></TableCell>
                      <TableCell className="text-end"><Money value={rs(m.repayments)} hideZero /></TableCell>
                      <TableCell className="text-end"><Money value={rs(m.eidi)} hideZero /></TableCell>
                      <TableCell className="text-end"><Money value={rs(m.bonus)} hideZero /></TableCell>
                      <TableCell className="text-end"><Money value={rs(m.other)} hideZero /></TableCell>
                      <TableCell className="num text-end">{m.count || ""}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell className="font-semibold">{r.year}</TableCell>
                    <TableCell className="text-end font-semibold"><Money value={sum("advances")} /></TableCell>
                    <TableCell className="text-end font-semibold"><Money value={sum("repayments")} /></TableCell>
                    <TableCell className="text-end font-semibold"><Money value={sum("eidi")} /></TableCell>
                    <TableCell className="text-end font-semibold"><Money value={sum("bonus")} /></TableCell>
                    <TableCell className="text-end font-semibold"><Money value={sum("other")} /></TableCell>
                    <TableCell className="num text-end font-semibold">{r.months.reduce((s, m) => s + m.count, 0)}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          </SectionCard>
        );
      }}
    </Loaded>
  );
}
