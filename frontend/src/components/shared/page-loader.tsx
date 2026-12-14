"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { BrandMark } from "@/components/brand/brand-mark";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

/**
 * Keeps a loader on screen for at least `minMs`, so a fast answer doesn't just flash past.
 * `finishing` turns on once the data is in and the minimum time has passed (the bar fills to 100%);
 * `showing` turns off a moment later.
 */
export function useLoaderGate(ready: boolean, minMs = 1600): { showing: boolean; finishing: boolean } {
  const started = useRef<number | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [showing, setShowing] = useState(true);
  useEffect(() => {
    if (started.current === null) started.current = performance.now();
  }, []);
  useEffect(() => {
    if (!ready) return;
    const elapsed = started.current === null ? 0 : performance.now() - started.current;
    const wait = Math.max(0, minMs - elapsed);
    const a = window.setTimeout(() => setFinishing(true), wait);
    const b = window.setTimeout(() => setShowing(false), wait + 450);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [ready, minMs]);
  return { showing, finishing };
}

/** Progress that eases toward 92% while waiting and jumps to 100% when the data is in. */
function useProgress(done: boolean, minMs: number): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (done) return;
    const start = performance.now();
    let frame = 0;
    const tick = () => {
      const t = performance.now() - start;
      setValue(92 * (1 - Math.exp(-t / (minMs / 2.4))));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [done, minMs]);
  return done ? 100 : value;
}

const DASHBOARD_STEPS = ["Opening the record book", "Adding up bills", "Checking payments received", "Working out who owes", "Drawing the chart"];

/** Loading screen for the dashboard: a status card with real-time progress over an outline of the page. */
export function DashboardLoader({ done, minMs = 1600 }: { done: boolean; minMs?: number }) {
  const progress = useProgress(done, minMs);
  const pct = Math.round(progress);
  const current = done ? DASHBOARD_STEPS.length : Math.min(DASHBOARD_STEPS.length - 1, Math.floor((progress / 92) * DASHBOARD_STEPS.length));

  return (
    <div aria-busy="true" aria-live="polite" aria-label={tr("Loading the dashboard")} className="animate-in fade-in duration-300">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <div className="text-2xl font-semibold tracking-tight">{tr("Dashboard")}</div>
          <div className="loader-shimmer h-4 w-72 max-w-[70vw] rounded-md" />
        </div>
        <div className="flex gap-2">
          <div className="loader-shimmer h-9 w-36 rounded-lg" />
          <div className="loader-shimmer h-9 w-32 rounded-lg" />
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-border/80 bg-muted/70 p-1">
        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-xs sm:p-5">
          <div className="flex items-center gap-4">
            <div className="relative grid size-12 shrink-0 place-items-center">
              <svg viewBox="0 0 48 48" className={cn("absolute inset-0 size-12", !done && "motion-safe:animate-spin [animation-duration:1.4s]")} aria-hidden="true">
                <circle cx="24" cy="24" r="21" fill="none" stroke="var(--border)" strokeWidth="3" />
                <circle cx="24" cy="24" r="21" fill="none" stroke="var(--foreground)" strokeWidth="3" strokeLinecap="round" strokeDasharray={done ? "132 132" : "34 132"} className="transition-[stroke-dasharray] duration-300" />
              </svg>
              <BrandMark className="size-7" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <div className="truncate font-semibold">{tr(done ? "Dashboard ready" : "Preparing your dashboard")}</div>
                <div className="num shrink-0 text-sm font-semibold tabular-nums">{pct}%</div>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                <div className="relative h-full rounded-full bg-foreground transition-[width] duration-200 ease-out" style={{ width: `${progress}%` }}>
                  {!done && <div className="loader-sheen absolute inset-0 rounded-full" />}
                </div>
              </div>
            </div>
          </div>
          <ol className="mt-4 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-5">
            {DASHBOARD_STEPS.map((s, i) => {
              const state = i < current ? "done" : i === current ? "active" : "waiting";
              return (
                <li key={s} className={cn("flex items-center gap-2 transition-colors duration-300", state === "waiting" && "text-muted-foreground/60", state === "active" && "font-medium text-foreground", state === "done" && "text-muted-foreground")}>
                  <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border transition-colors duration-300", state === "done" && "border-foreground bg-foreground text-background", state === "active" && "border-foreground", state === "waiting" && "border-border")}>
                    {state === "done" ? <Check className="size-2.5" strokeWidth={3} /> : state === "active" ? <span className="size-1.5 rounded-full bg-foreground motion-safe:animate-pulse" /> : null}
                  </span>
                  <span className="truncate">{tr(s)}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rounded-2xl border border-border/80 bg-muted/70 p-1">
            <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs">
              <div className="loader-shimmer h-3 w-24 rounded" />
              <div className="loader-shimmer h-7 w-36 rounded-md" />
            </div>
            <div className="px-3 pt-2 pb-1"><div className="loader-shimmer h-3 w-28 rounded" /></div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border/80 bg-muted/70 p-1">
        <div className="px-4 pt-2.5 pb-2"><div className="loader-shimmer h-3 w-40 rounded" /></div>
        <div className="flex h-[260px] items-end gap-2 rounded-xl border border-border/70 bg-card p-5 shadow-xs sm:gap-4">
          {[38, 55, 30, 70, 48, 82, 60, 44, 66, 90, 52, 74].map((h, i) => (
            <div key={i} className="loader-shimmer flex-1 rounded-sm" style={{ height: `${h}%`, animationDelay: `${i * 70}ms` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
