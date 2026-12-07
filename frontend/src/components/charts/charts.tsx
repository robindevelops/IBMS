"use client";

import { Suspense, use, type ReactNode } from "react";
import { browser } from "react-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCompactMoney, formatMoney } from "@/lib/domain/format";

const axisMoney = (v: number) => formatCompactMoney(v).replace("Rs ", "");

export const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export interface SeriesDef {
  key: string;
  label: string;
  color?: string;
  type?: "bar" | "line";
}

/** Charts measure the DOM, so they render only in the browser; a skeleton fills the slot on the server. */
function BrowserOnly({ children }: { children: ReactNode }) {
  use(browser("Charts measure their container in the browser"));
  return <>{children}</>;
}

function Frame({ height, children }: { height: number; children: ReactNode }) {
  return (
    <div style={{ height }} className="w-full">
      <Suspense fallback={<Skeleton className="h-full w-full" />}>
        <BrowserOnly>
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
            {children as React.ReactElement}
          </ResponsiveContainer>
        </BrowserOnly>
      </Suspense>
    </div>
  );
}

const axisProps = { tickLine: false, axisLine: false, fontSize: 11, stroke: "var(--muted-foreground)" } as const;

function MoneyTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="size-2 rounded-sm" style={{ background: p.color }} />
          <span className="text-muted-foreground">{p.name}</span>
          <span className="num ms-auto font-medium">{formatMoney(p.value, { decimals: 0 })}</span>
        </div>
      ))}
    </div>
  );
}

/** Bars and/or lines over categories (months, days). Values are PKR. */
export function TrendChart({ data, xKey, series, height = 280, stacked = false }: { data: Array<Record<string, string | number>>; xKey: string; series: SeriesDef[]; height?: number; stacked?: boolean }) {
  return (
    <Frame height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey={xKey} {...axisProps} />
        <YAxis {...axisProps} width={60} tickFormatter={axisMoney} />
        <Tooltip content={<MoneyTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
        <Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 12 }} />
        {series.map((s, i) =>
          s.type === "line" ? (
            <Line key={s.key} dataKey={s.key} name={s.label} stroke={s.color ?? CHART_COLORS[i % 5]} strokeWidth={2} dot={false} type="monotone" />
          ) : (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color ?? CHART_COLORS[i % 5]} radius={stacked ? 0 : [3, 3, 0, 0]} maxBarSize={36} stackId={stacked ? "a" : undefined} />
          ),
        )}
      </ComposedChart>
    </Frame>
  );
}

/** Horizontal bar ranking (top products, expense categories). */
export function RankingChart({ data, height = 280, color = "var(--chart-1)" }: { data: Array<{ name: string; value: number }>; height?: number; color?: string }) {
  return (
    <Frame height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid horizontal={false} stroke="var(--border)" />
        <XAxis type="number" {...axisProps} tickFormatter={axisMoney} />
        <YAxis type="category" dataKey="name" {...axisProps} width={150} tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)} />
        <Tooltip content={<MoneyTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
        <Bar dataKey="value" name="Amount" fill={color} radius={[0, 3, 3, 0]} maxBarSize={18} />
      </BarChart>
    </Frame>
  );
}

/** Donut for composition (expenses by category, payment methods). */
export function DonutChart({ data, height = 240 }: { data: Array<{ name: string; value: number }>; height?: number }) {
  return (
    <Frame height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={1.5} stroke="var(--card)">
          {data.map((_, i) => (
            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip content={<MoneyTooltip />} />
        <Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 12 }} layout="vertical" align="right" verticalAlign="middle" />
      </PieChart>
    </Frame>
  );
}
