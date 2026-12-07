"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BrandMark } from "@/components/brand/brand-mark";
import { DateRangePicker, useDateFilter } from "@/components/shared/date-range-picker";
import { Money } from "@/components/shared/money";
import { useData } from "@/lib/data/store";
import { downloadCSV } from "@/lib/download";
import { isWithin } from "@/lib/domain/dates";
import { formatDate } from "@/lib/domain/format";
import { openingBalanceFor, type LedgerEntry } from "@/lib/domain/ledger";
import { round2, sum } from "@/lib/domain/money";

/**
 * Party ledger (khata) statement with a date filter, opening balance brought
 * forward, running balance, CSV export and printing. Used for customers and
 * suppliers. `balanceLabel` explains what a positive balance means.
 */
export function LedgerStatement({
  entries,
  partyName,
  partyCode,
  title,
  balanceLabel,
  debitLabel = "Debit",
  creditLabel = "Credit",
}: {
  entries: readonly LedgerEntry[];
  partyName: string;
  partyCode: string;
  title: string;
  balanceLabel: string;
  debitLabel?: string;
  creditLabel?: string;
}) {
  const { state } = useData();
  const [filter, setFilter] = useDateFilter("all");
  const range = filter.range;
  const opening = useMemo(() => openingBalanceFor(entries, range.from), [entries, range.from]);
  const rows = useMemo(() => entries.filter((e) => isWithin(e.date, range)), [entries, range]);
  const closing = rows.length ? rows[rows.length - 1].balance : opening;
  const totalDebit = sum(rows, (e) => e.debit);
  const totalCredit = sum(rows, (e) => e.credit);
  const showOpening = filter.preset !== "all";

  const exportCSV = () => {
    downloadCSV(`statement-${partyCode}`, [
      ["Date", "Document", "Description", debitLabel, creditLabel, "Balance"],
      ...(showOpening ? [[range.from, "", "Opening balance", "", "", round2(opening)]] : []),
      ...rows.map((e) => [e.date, e.number, e.description, e.debit || "", e.credit || "", e.balance]),
    ]);
  };

  return (
    <div className="rounded-lg border bg-card shadow-xs">
      <div className="no-print flex flex-wrap items-center gap-2 border-b p-3">
        <DateRangePicker value={filter} onChange={setFilter} />
        <span className="text-xs text-muted-foreground">{balanceLabel}</span>
        <div className="ms-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={exportCSV} disabled={rows.length === 0}>
            <Download /> Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer /> Print statement
          </Button>
        </div>
      </div>

      <div className="print-area bg-card">
        {/* Header only visible on paper */}
        <div className="hidden items-start justify-between border-b p-4 print:flex">
          <div className="flex items-center gap-2">
            <BrandMark className="size-9" />
            <div>
              <div className="font-bold">{state.settings.businessName}</div>
              <div className="text-xs">{state.settings.address}, {state.settings.city} · {state.settings.phones}</div>
            </div>
          </div>
          <div className="text-end text-xs">
            <div className="text-sm font-semibold uppercase">{title}</div>
            <div>{partyName} ({partyCode})</div>
            <div>{filter.preset === "all" ? "All transactions" : `${formatDate(range.from)} – ${formatDate(range.to)}`}</div>
            <div className="mt-1 font-medium text-amber-700">Demo data — not a real statement</div>
          </div>
        </div>

        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead className="ps-4">Date</TableHead>
              <TableHead>Document</TableHead>
              <TableHead className="hidden md:table-cell print:table-cell">Description</TableHead>
              <TableHead className="text-end">{debitLabel}</TableHead>
              <TableHead className="text-end">{creditLabel}</TableHead>
              <TableHead className="pe-4 text-end">Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {showOpening && (
              <TableRow className="bg-muted/20">
                <TableCell className="ps-4 text-xs">{formatDate(range.from)}</TableCell>
                <TableCell colSpan={4} className="text-xs font-medium">Opening balance brought forward</TableCell>
                <TableCell className="pe-4 text-end"><Money value={opening} className="font-medium" /></TableCell>
              </TableRow>
            )}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No transactions in this period.</TableCell>
              </TableRow>
            )}
            {rows.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="ps-4 text-xs whitespace-nowrap">{formatDate(e.date)}</TableCell>
                <TableCell>
                  {e.href ? (
                    <Link href={e.href} className="num text-primary hover:underline">{e.number}</Link>
                  ) : (
                    <span className="num">{e.number}</span>
                  )}
                </TableCell>
                <TableCell className="hidden max-w-[360px] truncate text-xs text-muted-foreground md:table-cell print:table-cell">{e.description}</TableCell>
                <TableCell className="text-end">{e.debit ? <Money value={e.debit} /> : ""}</TableCell>
                <TableCell className="text-end">{e.credit ? <Money value={e.credit} /> : ""}</TableCell>
                <TableCell className="pe-4 text-end"><Money value={e.balance} className="font-medium" /></TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter className="bg-muted/40">
            <TableRow>
              <TableCell className="ps-4 text-xs" colSpan={2}>{rows.length} transactions</TableCell>
              <TableCell className="hidden md:table-cell print:table-cell" />
              <TableCell className="text-end"><Money value={totalDebit} className="font-semibold" /></TableCell>
              <TableCell className="text-end"><Money value={totalCredit} className="font-semibold" /></TableCell>
              <TableCell className="pe-4 text-end"><Money value={closing} className="font-bold" /></TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}
