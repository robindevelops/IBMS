"use client";

import { Suspense, use, type ReactNode } from "react";
import { browser } from "react-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Label,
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
import { useIsMobile } from "@/hooks/use-mobile";
import { formatCompactMoney, formatMoney } from "@/lib/domain/format";
import { tr } from "@/lib/i18n";

/** Short axis labels on one line: 1.35Cr, 90L, 45K (no "Rs", no trailing zeros). */
function axisMoney(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  const trim = (n: number, d: number) => String(Number(n.toFixed(d)));
  if (abs >= 10_000_000) return `${sign}${trim(abs / 10_000_000, 2)}Cr`;
  if (abs >= 100_000) return `${sign}${trim(abs / 100_000, 1)}L`;
  if (abs >= 1_000) return `${sign}${trim(abs / 1_000, 0)}K`;
  return `${sign}${abs.toFixed(0)}`;
}

export const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
  "var(--chart-7)",
  "var(--chart-8)",
];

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
    <div style={{ height }} className="w-full [&_.recharts-surface]:outline-none [&_.recharts-wrapper]:outline-none">
      <Suspense fallback={<Skeleton className="h-full w-full rounded-lg" />}>
        <BrowserOnly>
          <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
            {children as React.ReactElement}
          </ResponsiveContainer>
        </BrowserOnly>
      </Suspense>
    </div>
  );
}

const axisProps = { tickLine: false, axisLine: false, fontSize: 11, stroke: "var(--muted-foreground)", tickMargin: 8 } as const;
const gridProps = { stroke: "var(--border)", strokeDasharray: "3 4" } as const;

function MoneyTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string; payload?: { fill?: string } }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-44 rounded-xl border border-border bg-popover px-3.5 py-2.5 text-xs text-popover-foreground shadow-lg">
      {label && <div className="mb-1.5 font-medium text-muted-foreground">{tr(label)}</div>}
      <div className="space-y-1">
        {payload.map((p) => (
          <div key={p.name} className="flex items-center gap-2">
            <span className="size-2 shrink-0 rounded-full ring-1 ring-black/5" style={{ background: p.color ?? p.payload?.fill }} />
            <span className="text-muted-foreground">{tr(p.name)}</span>
            <span className="num ms-auto ps-3 font-semibold text-foreground">{tr(formatMoney(p.value, { decimals: 0 }))}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Legend text in the body colour; the swatch carries the series colour. */
const legendText = (value: string) => <span className="text-xs text-foreground/75">{tr(value)}</span>;

const CELL = 6;
const GAP = 2;

/** One bar drawn as a stack of small squares, filled from the bottom. */
function PixelBar({ x = 0, y = 0, width = 0, height = 0, fill }: { x?: number; y?: number; width?: number; height?: number; fill?: string }) {
  if (width <= 0 || height <= 0) return null;
  const cols = Math.max(1, Math.floor((width + GAP) / (CELL + GAP)));
  const rows = Math.max(1, Math.round(height / (CELL + GAP)));
  const left = x + (width - (cols * (CELL + GAP) - GAP)) / 2;
  const bottom = y + height;
  const cells = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) cells.push(<rect key={`${r}-${c}`} x={left + c * (CELL + GAP)} y={bottom - (r + 1) * (CELL + GAP) + GAP} width={CELL} height={CELL} rx={1} fill={fill} />);
  return <g>{cells}</g>;
}

/** The faint empty squares behind each bar, full height. */
function PixelTrack(props: { x?: number; y?: number; width?: number; height?: number }) {
  return <g opacity={0.55}><PixelBar {...props} fill="var(--muted)" /></g>;
}

/** Bars and/or lines over categories (months, days). Values are PKR. */
export function TrendChart({
  data,
  xKey,
  series,
  height = 280,
  stacked = false,
  highlightLast = false,
  pixel = false,
}: {
  data: Array<Record<string, string | number>>;
  xKey: string;
  series: SeriesDef[];
  height?: number;
  stacked?: boolean;
  /** Draw earlier bars in a soft tint so the latest period stands out */
  highlightLast?: boolean;
  /** Bars drawn as stacks of small squares over a faint grid */
  pixel?: boolean;
}) {
  const isMobile = useIsMobile();
  const last = data.length - 1;
  return (
    <Frame height={isMobile ? Math.min(height, 240) : height}>
      <ComposedChart data={data} margin={{ top: 8, right: isMobile ? 4 : 8, left: isMobile ? 0 : 4, bottom: 0 }} barGap={isMobile ? 2 : 4} barCategoryGap="22%">
        {!pixel && <CartesianGrid vertical={false} {...gridProps} />}
        <XAxis dataKey={xKey} {...axisProps} minTickGap={isMobile ? 18 : 8} interval="preserveStartEnd" />
        <YAxis {...axisProps} width={isMobile ? 46 : 60} tickFormatter={axisMoney} />
        <Tooltip content={<MoneyTooltip />} cursor={pixel ? { fill: "var(--foreground)", opacity: 0.04 } : ({ fill: "var(--muted)", opacity: 0.8, radius: 8 } as object)} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ paddingTop: 10 }} formatter={legendText} />
        {series.map((s, i) =>
          s.type === "line" ? (
            <Line
              key={s.key}
              dataKey={s.key}
              name={s.label}
              stroke={s.color ?? CHART_COLORS[i % CHART_COLORS.length]}
              strokeWidth={2.5}
              dot={{ r: 3, strokeWidth: 2, fill: "var(--card)" }}
              activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--card)" }}
              type="monotone"
            />
          ) : (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color ?? CHART_COLORS[i % CHART_COLORS.length]}
              radius={stacked || pixel ? 0 : [6, 6, 0, 0]}
              maxBarSize={pixel ? 30 : 38}
              stackId={stacked ? "a" : undefined}
              {...(pixel ? { shape: <PixelBar />, background: <PixelTrack /> } : {})}
            >
              {highlightLast && data.map((_, idx) => <Cell key={idx} fillOpacity={idx === last ? 1 : 0.32} />)}
            </Bar>
          ),
        )}
      </ComposedChart>
    </Frame>
  );
}

/** Horizontal bar ranking (top products, expense categories). */
export function RankingChart({ data, height = 280, color = "var(--chart-1)" }: { data: Array<{ name: string; value: number }>; height?: number; color?: string }) {
  const isMobile = useIsMobile();
  const maxChars = isMobile ? 14 : 22;
  return (
    <Frame height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: isMobile ? 8 : 16, left: 0, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid horizontal={false} {...gridProps} />
        <XAxis type="number" {...axisProps} tickFormatter={axisMoney} />
        <YAxis type="category" dataKey="name" {...axisProps} width={isMobile ? 96 : 150} tickFormatter={(v: string) => (v.length > maxChars ? `${v.slice(0, maxChars - 1)}…` : v)} />
        <Tooltip content={<MoneyTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.7 }} />
        <Bar dataKey="value" name="Amount" fill={color} radius={[0, 6, 6, 0]} maxBarSize={14} background={{ fill: "var(--muted)", radius: 6 } as object} />
      </BarChart>
    </Frame>
  );
}

/** Donut for composition (expenses by category, payment methods), with the total in the centre. */
export function DonutChart({ data, height = 240 }: { data: Array<{ name: string; value: number }>; height?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <Frame height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="66%" outerRadius="92%" paddingAngle={2} cornerRadius={6} stroke="var(--card)" strokeWidth={2}>
          {data.map((_, i) => (
            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
          ))}
          <Label
            position="center"
            content={({ viewBox }) => {
              const vb = viewBox as { cx?: number; cy?: number } | undefined;
              if (vb?.cx == null || vb.cy == null) return null;
              return (
                <text x={vb.cx} y={vb.cy} textAnchor="middle" dominantBaseline="middle">
                  <tspan x={vb.cx} dy="-0.5em" className="fill-muted-foreground" fontSize={11}>
                    {tr("Total")}
                  </tspan>
                  <tspan x={vb.cx} dy="1.4em" className="num fill-foreground" fontSize={17} fontWeight={700}>
                    {tr(formatCompactMoney(total))}
                  </tspan>
                </text>
              );
            }}
          />
        </Pie>
        <Tooltip content={<MoneyTooltip />} />
        <Legend iconType="circle" iconSize={8} layout="horizontal" align="center" verticalAlign="bottom" formatter={legendText} wrapperStyle={{ lineHeight: "20px", paddingTop: 8 }} />
      </PieChart>
    </Frame>
  );
}
