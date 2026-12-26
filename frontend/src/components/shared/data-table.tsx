"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { downloadCSV } from "@/lib/download";
import { cn } from "@/lib/utils";
import { EmptyState } from "./states";
import { SearchInput } from "./search-input";
import { FilterDropdown } from "./filter-dropdown";
import { tr } from "@/lib/i18n";

export interface Column<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Enables sorting on this column */
  sortValue?: (row: T) => string | number;
  /** Value written to CSV (defaults to sortValue) */
  exportValue?: (row: T) => string | number;
  align?: "left" | "right" | "center";
  className?: string;
  headerClassName?: string;
  /** Hide on small screens to keep tables readable on phones */
  hideBelow?: "sm" | "md" | "lg" | "xl";
}

/** A named ordering shown in the toolbar's "Sort" picker, e.g. Latest first / Oldest first. */
export interface SortOption {
  value: string;
  label: string;
  sort: { id: string; desc: boolean };
}

export interface FilterDef<T> {
  id: string;
  label: string;
  options: Array<{ value: string; label: string }>;
  predicate: (row: T, value: string) => boolean;
}

const HIDE: Record<NonNullable<Column<unknown>["hideBelow"]>, string> = {
  sm: "hidden sm:table-cell",
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
};

/** On phones the first column (name / date / number) stays in view while the table scrolls sideways, capped so it never crowds out the numbers. */
const STICKY_FIRST = "max-md:sticky max-md:start-0 max-md:z-[1] max-md:max-w-[165px] max-md:whitespace-normal max-md:bg-card max-md:shadow-[1px_0_0_0_var(--border)]";

export function DataTable<T>({
  data,
  columns,
  getRowId,
  searchText,
  searchPlaceholder = "Search…",
  filters = [],
  defaultSort,
  sortOptions,
  pageSize: initialPageSize = 15,
  rowHref,
  toolbar,
  footer,
  emptyTitle = "No records yet",
  emptyDescription,
  emptyAction,
  exportFileName,
  className,
  rowClassName,
  dense = false,
}: {
  data: readonly T[];
  columns: Column<T>[];
  getRowId: (row: T) => string;
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  filters?: FilterDef<T>[];
  defaultSort?: { id: string; desc?: boolean };
  /** Shows a "Sort" picker in the toolbar; it stays in step with the column-header sort. */
  sortOptions?: SortOption[];
  pageSize?: number;
  rowHref?: (row: T) => string;
  toolbar?: ReactNode;
  /** Footer cells keyed by column id (e.g. totals of the filtered rows); aligned with that column */
  footer?: (rows: readonly T[]) => Partial<Record<string, ReactNode>>;
  emptyTitle?: string;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  exportFileName?: string;
  className?: string;
  rowClassName?: (row: T) => string | undefined;
  dense?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ id: string; desc: boolean } | null>(defaultSort ? { id: defaultSort.id, desc: !!defaultSort.desc } : null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let rows = data.filter((row) => {
      if (q && searchText && !searchText(row).toLowerCase().includes(q)) return false;
      for (const f of filters) {
        const v = filterValues[f.id];
        if (v && v !== "__all" && !f.predicate(row, v)) return false;
      }
      return true;
    });
    if (sort) {
      const col = columns.find((c) => c.id === sort.id);
      if (col?.sortValue) {
        const get = col.sortValue;
        rows = [...rows].sort((a, b) => {
          const va = get(a);
          const vb = get(b);
          const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true });
          return sort.desc ? -cmp : cmp;
        });
      }
    }
    return rows;
  }, [data, query, searchText, filters, filterValues, sort, columns]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const activeFilterCount = Object.values(filterValues).filter((v) => v && v !== "__all").length + (query ? 1 : 0);

  const toggleSort = (id: string) => {
    setSort((s) => (s?.id === id ? (s.desc ? null : { id, desc: true }) : { id, desc: false }));
  };

  const exportCSV = () => {
    const header = columns.map((c) => c.header);
    const rows = filtered.map((r) => columns.map((c) => (c.exportValue ?? c.sortValue)?.(r) ?? ""));
    downloadCSV(exportFileName ?? "export", [header, ...rows]);
  };

  const alignClass = (a?: Column<T>["align"]) => (a === "right" ? "text-end" : a === "center" ? "text-center" : "text-start");

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm", className)}>
      <div className="flex flex-col gap-2.5 border-b border-border/70 px-3.5 py-3 sm:px-5 sm:py-3.5 lg:flex-row lg:items-center">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {searchText && (
            <SearchInput
              value={query}
              onChange={(v) => {
                setQuery(v);
                setPage(0);
              }}
              placeholder={tr(searchPlaceholder)}
              className="w-full sm:w-72"
            />
          )}
          {filters.map((f) => (
            <FilterDropdown
              key={f.id}
              label={tr(f.label)}
              value={filterValues[f.id] ?? "__all"}
              options={f.options}
              onChange={(v) => {
                setFilterValues((prev) => ({ ...prev, [f.id]: v }));
                setPage(0);
              }}
            />
          ))}
          {sortOptions && sortOptions.length > 0 && (
            <Select
              value={sortOptions.find((o) => sort?.id === o.sort.id && sort.desc === o.sort.desc)?.value ?? "__column"}
              onValueChange={(v) => {
                const o = sortOptions.find((x) => x.value === v);
                if (o) {
                  setSort({ ...o.sort });
                  setPage(0);
                }
              }}
            >
              <SelectTrigger size="sm" className="h-9 min-w-0 flex-1 sm:h-8 sm:flex-none sm:min-w-[150px]" aria-label={tr("Sort")}>
                <ArrowUpDown className="size-3.5 text-muted-foreground" />
                <span className="text-muted-foreground">{tr("Sort")}:</span>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sortOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {tr(o.label)}
                  </SelectItem>
                ))}
                <SelectItem value="__column" disabled className="hidden">
                  {tr("By column")}
                </SelectItem>
              </SelectContent>
            </Select>
          )}
          {activeFilterCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery("");
                setFilterValues({});
                setPage(0);
              }}
            >
              {tr("Clear filters")}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toolbar}
          {exportFileName && (
            <Button variant="outline" size="sm" onClick={exportCSV} disabled={filtered.length === 0}>
              <Download />
              {tr("Export CSV")}
            </Button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        data.length === 0 ? (
          <EmptyState title={tr(emptyTitle)} description={emptyDescription} action={emptyAction} />
        ) : (
          <EmptyState icon={SearchX} title={tr("No matching records")} description={tr("Try a different search or clear the filters.")} />
        )
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {columns.map((c, i) => (
                <TableHead key={c.id} className={cn("h-10", sort?.id === c.id && "text-foreground", alignClass(c.align), c.hideBelow && HIDE[c.hideBelow], i === 0 && STICKY_FIRST, c.headerClassName)}>
                  {c.sortValue ? (
                    <button type="button" onClick={() => toggleSort(c.id)} className={cn("-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:bg-muted hover:text-foreground", c.align === "right" && "flex-row-reverse")} aria-label={tr(`Sort by ${c.header}`)}>
                      {tr(c.header)}
                      {sort?.id === c.id ? sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" /> : <ArrowUpDown className="size-3 opacity-35" />}
                    </button>
                  ) : (
                    tr(c.header)
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => {
              const href = rowHref?.(row);
              return (
                <TableRow
                  key={getRowId(row)}
                  className={cn(href && "cursor-pointer outline-none focus-visible:bg-accent", rowClassName?.(row))}
                  onClick={href ? (e) => {
                    if ((e.target as HTMLElement).closest("a,button,input,[role=checkbox]")) return;
                    router.push(href);
                  } : undefined}
                  onKeyDown={href ? (e) => {
                    if (e.key === "Enter") router.push(href);
                  } : undefined}
                  tabIndex={href ? 0 : undefined}
                >
                  {columns.map((c, i) => (
                    <TableCell key={c.id} className={cn(dense ? "py-2" : "py-3", alignClass(c.align), c.hideBelow && HIDE[c.hideBelow], i === 0 && STICKY_FIRST, c.className)}>
                      {c.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
          {footer && (
            <TableFooter>
              <TableRow className="hover:bg-transparent">
                {(() => {
                  const cells = footer(filtered);
                  return columns.map((c, i) => (
                    <TableCell key={c.id} className={cn("py-2", alignClass(c.align), c.hideBelow && HIDE[c.hideBelow], i === 0 && STICKY_FIRST)}>
                      {cells[c.id] ?? null}
                    </TableCell>
                  ));
                })()}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      )}

      {filtered.length > 0 && (
        <div className="flex flex-col items-center justify-between gap-2.5 border-t bg-muted/20 px-3.5 py-3 text-xs text-muted-foreground sm:flex-row sm:px-5">
          <div className="text-center sm:text-start">
            {tr("Showing")} <span className="num font-medium text-foreground">{safePage * pageSize + 1}–{Math.min((safePage + 1) * pageSize, filtered.length)}</span> {tr("of")}{tr(" ")}
            <span className="num font-medium text-foreground">{filtered.length}</span>
            {filtered.length !== data.length && <> {tr("(filtered from")} {data.length})</>}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="hidden sm:inline">{tr("Rows")}</span>
            <Select
              value={String(pageSize)}
              onValueChange={(v) => {
                setPageSize(Number(v));
                setPage(0);
              }}
            >
              <SelectTrigger size="sm" className="h-9 w-[68px] sm:h-8 sm:w-[70px]" aria-label={tr("Rows per page")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 15, 25, 50, 100].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="num px-1">
              {tr("Page")} {safePage + 1} / {pageCount}
            </span>
            <Button variant="outline" size="icon-sm" className="hidden sm:inline-flex" onClick={() => setPage(0)} disabled={safePage === 0} aria-label={tr("First page")}>
              <ChevronsLeft className="rtl:rotate-180" />
            </Button>
            <Button variant="outline" size="icon-sm" className="size-9 sm:size-7" onClick={() => setPage(safePage - 1)} disabled={safePage === 0} aria-label={tr("Previous page")}>
              <ChevronLeft className="rtl:rotate-180" />
            </Button>
            <Button variant="outline" size="icon-sm" className="size-9 sm:size-7" onClick={() => setPage(safePage + 1)} disabled={safePage >= pageCount - 1} aria-label={tr("Next page")}>
              <ChevronRight className="rtl:rotate-180" />
            </Button>
            <Button variant="outline" size="icon-sm" className="hidden sm:inline-flex" onClick={() => setPage(pageCount - 1)} disabled={safePage >= pageCount - 1} aria-label={tr("Last page")}>
              <ChevronsRight className="rtl:rotate-180" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
