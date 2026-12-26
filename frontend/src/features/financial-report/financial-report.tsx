"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { ErrorState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage } from "@/lib/api/client";
import { useCan } from "@/lib/api/session";
import { tr } from "@/lib/i18n";
import { todayPK } from "@/features/record-book/common";
import { periodFromParams, rangeLabel, type Period } from "./period";
import { PeriodPicker } from "./period-picker";
import { REPORTS, buildReport, docSheets, type ReportId } from "./reports";
import { CustomersSection } from "./sections/customers";
import { CashFlowSection, ExpensesSection, StaffSection } from "./sections/money";
import { OverviewSection } from "./sections/overview";
import { MonthlySection, YearlySection } from "./sections/periods";
import { ProfitSection, RevenueSection } from "./sections/revenue";
import { downloadXlsx } from "./xlsx";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "monthly", label: "Monthly" },
  { id: "yearly", label: "Yearly" },
  { id: "revenue", label: "Revenue" },
  { id: "profit", label: "Profitability" },
  { id: "cashflow", label: "Cash flow" },
  { id: "customers", label: "Customers" },
  { id: "expenses", label: "Expenses" },
  { id: "staff", label: "Staff" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/**
 * Financial Report: the shop's figures turned into answers. Every section reads the same
 * journal-based API, filtered by one period chosen at the top; the period and section are
 * kept in the address so a view can be bookmarked or opened again.
 */
export function FinancialReportView() {
  const canSee = useCan("accounts.view");
  const canSeeStaff = useCan("employees.view");
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const today = todayPK();
  const period = periodFromParams(new URLSearchParams(params.toString()), today);
  const tabParam = params.get("tab") as TabId | null;
  const tab: TabId = tabParam && TABS.some((t) => t.id === tabParam) ? tabParam : "overview";

  const setUrl = (next: { tab?: TabId; period?: Period }) => {
    const sp = new URLSearchParams(params.toString());
    if (next.tab) sp.set("tab", next.tab);
    if (next.period) {
      sp.delete("period");
      sp.delete("from");
      sp.delete("to");
      if (next.period.preset === "custom") {
        sp.set("from", next.period.range.from);
        sp.set("to", next.period.range.to);
      } else sp.set("period", next.period.preset);
    }
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  };

  if (!canSee) {
    return (
      <>
        <PageHeader title={tr("Financial Report")} />
        <ErrorState title={tr("Not available for your role")} description={tr("The financial report is limited to roles that may see the accounts. Ask the owner if you need access.")} />
      </>
    );
  }

  const range = period.range;
  return (
    <>
      <PageHeader
        title={tr("Financial Report")}
        description={tr("How the business is really doing: what was billed, what was collected, what was spent, what is still owed, and what the records can't tell you yet.")}
        actions={
          <>
            <PeriodPicker value={period} onChange={(p) => setUrl({ period: p })} today={today} className="w-full sm:w-auto" />
            <ExportMenu period={period} canSeeStaff={canSeeStaff} />
          </>
        }
      />
      <Tabs value={tab} onValueChange={(v) => setUrl({ tab: v as TabId })}>
        <div className="no-print -mx-1 mb-5 overflow-x-auto px-1 pb-1">
          <TabsList className="w-max">
            {TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id}>
                {tr(t.label)}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="overview"><OverviewSection range={range} /></TabsContent>
        <TabsContent value="monthly"><MonthlySection range={range} /></TabsContent>
        <TabsContent value="yearly"><YearlySection /></TabsContent>
        <TabsContent value="revenue"><RevenueSection range={range} /></TabsContent>
        <TabsContent value="profit"><ProfitSection range={range} /></TabsContent>
        <TabsContent value="cashflow"><CashFlowSection key={`${range.from}-${range.to}`} range={range} /></TabsContent>
        <TabsContent value="customers"><CustomersSection range={range} /></TabsContent>
        <TabsContent value="expenses"><ExpensesSection range={range} /></TabsContent>
        <TabsContent value="staff"><StaffSection range={range} /></TabsContent>
      </Tabs>
    </>
  );
}

function ExportMenu({ period, canSeeStaff }: { period: Period; canSeeStaff: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const reports = REPORTS.filter((r) => r.id !== "staff" || canSeeStaff);

  async function excel(id: ReportId) {
    setBusy(id);
    try {
      const doc = await buildReport(id, period.range, { canSeeStaff });
      downloadXlsx(`ittehad-${id}-${period.range.from}-to-${period.range.to}`, docSheets(doc));
      toast.success(tr(`${doc.title} downloaded`));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  function pdf(id: ReportId) {
    const url = `/financial-report/print?report=${id}&from=${period.range.from}&to=${period.range.to}`;
    window.open(url, "_blank", "noopener");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-9" disabled={!!busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Download />} {tr("Reports")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(18rem,calc(100vw-2rem))]">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{tr(`For ${rangeLabel(period.range)}`)}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {reports.map((r) => (
          <DropdownMenuSub key={r.id}>
            <DropdownMenuSubTrigger>{tr(r.label)}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onSelect={() => pdf(r.id)}>
                <FileText /> {tr("PDF (print or save)")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void excel(r.id)}>
                <FileSpreadsheet /> {tr("Excel (.xlsx)")}
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
