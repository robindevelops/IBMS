"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Paper the bill can be printed on. Sizes are the standard published ones (ISO 216, US, and
 * common receipt rolls); nothing here is a measurement of the shop's own paper.
 * A roll has no fixed height: the page is made exactly as long as the bill.
 */
export type PaperKind = "shop" | "sheet" | "roll";
export interface PaperSize {
  id: string;
  label: string;
  kind: PaperKind;
  widthMm: number;
  /** null for a roll */
  heightMm: number | null;
}

export const PAPER_SIZES: PaperSize[] = [
  { id: "shop", label: "Shop bill page design (A5)", kind: "shop", widthMm: 148, heightMm: 210 },
  { id: "a3", label: "A3 · 297 × 420 mm", kind: "sheet", widthMm: 297, heightMm: 420 },
  { id: "a4", label: "A4 · 210 × 297 mm", kind: "sheet", widthMm: 210, heightMm: 297 },
  { id: "a5", label: "A5 · 148 × 210 mm", kind: "sheet", widthMm: 148, heightMm: 210 },
  { id: "a6", label: "A6 · 105 × 148 mm", kind: "sheet", widthMm: 105, heightMm: 148 },
  { id: "b5", label: "B5 · 176 × 250 mm", kind: "sheet", widthMm: 176, heightMm: 250 },
  { id: "f4", label: "Folio / F4 · 210 × 330 mm", kind: "sheet", widthMm: 210, heightMm: 330 },
  { id: "letter", label: "Letter · 8.5 × 11 in", kind: "sheet", widthMm: 215.9, heightMm: 279.4 },
  { id: "legal", label: "Legal · 8.5 × 14 in", kind: "sheet", widthMm: 215.9, heightMm: 355.6 },
  { id: "half-letter", label: "Half letter · 5.5 × 8.5 in", kind: "sheet", widthMm: 139.7, heightMm: 215.9 },
  { id: "executive", label: "Executive · 7.25 × 10.5 in", kind: "sheet", widthMm: 184.2, heightMm: 266.7 },
  { id: "dot-matrix", label: "Computer paper (dot-matrix) · 9.5 × 11 in", kind: "sheet", widthMm: 241.3, heightMm: 279.4 },
  { id: "roll-80", label: "Receipt roll · 80 mm", kind: "roll", widthMm: 80, heightMm: null },
  { id: "roll-76", label: "Receipt roll · 76 mm (dot-matrix)", kind: "roll", widthMm: 76, heightMm: null },
  { id: "roll-58", label: "Receipt roll · 58 mm", kind: "roll", widthMm: 58, heightMm: null },
];

export interface PaperChoice {
  /** an id from PAPER_SIZES, or "custom" */
  id: string;
  landscape: boolean;
  customWidthMm: number;
  /** 0 = a roll (no fixed height) */
  customHeightMm: number;
}

const DEFAULT_CHOICE: PaperChoice = { id: "shop", landscape: false, customWidthMm: 100, customHeightMm: 150 };
const KEY = "ibms.print.paper";

/** Limits a printer can realistically take; keeps a typo from making a 5 m page. */
export const CUSTOM_LIMITS = { minW: 40, maxW: 500, minH: 50, maxH: 1200 };

export function resolvePaper(c: PaperChoice): PaperSize {
  if (c.id === "custom") {
    const w = clamp(c.customWidthMm, CUSTOM_LIMITS.minW, CUSTOM_LIMITS.maxW);
    const h = c.customHeightMm > 0 ? clamp(c.customHeightMm, CUSTOM_LIMITS.minH, CUSTOM_LIMITS.maxH) : null;
    return { id: "custom", label: h ? `Custom · ${w} × ${h} mm` : `Custom roll · ${w} mm`, kind: h ? "sheet" : "roll", widthMm: w, heightMm: h };
  }
  const p = PAPER_SIZES.find((s) => s.id === c.id) ?? PAPER_SIZES[0];
  if (p.kind === "sheet" && c.landscape && p.heightMm) return { ...p, widthMm: p.heightMm, heightMm: p.widthMm };
  return p;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
}

// The choice is kept on this computer (each shop PC may have a different printer).
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: PaperChoice } | null = null;
function read(): PaperChoice {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
  if (cached && cached.raw === raw) return cached.value;
  let value = DEFAULT_CHOICE;
  try {
    if (raw) value = { ...DEFAULT_CHOICE, ...(JSON.parse(raw) as Partial<PaperChoice>) };
  } catch {
    value = DEFAULT_CHOICE;
  }
  cached = { raw, value };
  return value;
}

export function usePaperChoice(): [PaperChoice, (patch: Partial<PaperChoice>) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    read,
    () => DEFAULT_CHOICE,
  );
  const update = useCallback((patch: Partial<PaperChoice>) => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch }));
    listeners.forEach((l) => l());
  }, []);
  return [value, update];
}
