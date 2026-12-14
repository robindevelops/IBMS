import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n/core";

/** Colours of the Ittehad logo supplied by the owner (13 Dec 2026). */
const NAVY = "#353a7c";
const GOLD = "#e9b31f";
const GOLD_LIGHT = "#f7d368";
const RED = "#ea4335";
const CREAM = "#fbe7a6";

/**
 * The Ittehad logo: red ITTEHAD lettering with a cream outline on a navy panel,
 * gold bars above and below, and a gold diamond at the top and bottom centre.
 * Redrawn as a vector from the image the owner sent, so it stays sharp at any size.
 */
export function IttehadLogo({ className, title = "Ittehad" }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 240 76" role="img" aria-label={title} className={cn("h-9 w-auto", className)}>
      <defs>
        <filter id="ittehad-shadow" x="-10%" y="-10%" width="120%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="1.6" floodColor="#000" floodOpacity="0.25" />
        </filter>
      </defs>
      <g filter="url(#ittehad-shadow)">
        <rect x="4" y="13" width="232" height="50" rx="2" fill={NAVY} />
        <rect x="4" y="13" width="232" height="5" rx="1.5" fill={GOLD} />
        <rect x="4" y="58" width="232" height="5" rx="1.5" fill={GOLD} />
      </g>
      {[15.5, 60.5].map((cy) => (
        <g key={cy} transform={`translate(120 ${cy}) rotate(45)`}>
          <rect x="-8" y="-8" width="16" height="16" rx="1.5" fill={GOLD} />
          <rect x="-8" y="-8" width="8" height="8" rx="1" fill={GOLD_LIGHT} opacity="0.7" />
        </g>
      ))}
      <text
        x="120"
        y="49.5"
        textAnchor="middle"
        fontFamily="'Arial Black', 'Helvetica Neue', Arial, sans-serif"
        fontWeight="900"
        fontSize="30"
        letterSpacing="2.5"
        fill={RED}
        stroke={CREAM}
        strokeWidth="2.6"
        strokeLinejoin="round"
        paintOrder="stroke"
        style={{ filter: "drop-shadow(0 2px 0 rgba(0,0,0,0.35))" }}
      >
        ITTEHAD
      </text>
    </svg>
  );
}

/** Square version for small spaces (collapsed sidebar, documents): the logo's panel with a single "I". */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="7" fill={NAVY} />
      <rect x="0" y="4" width="32" height="2.5" fill={GOLD} />
      <rect x="0" y="25.5" width="32" height="2.5" fill={GOLD} />
      <text
        x="16"
        y="23"
        textAnchor="middle"
        fontFamily="'Arial Black', 'Helvetica Neue', Arial, sans-serif"
        fontWeight="900"
        fontSize="18"
        fill={RED}
        stroke={CREAM}
        strokeWidth="1.6"
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        I
      </text>
    </svg>
  );
}

export function BrandLockup({ compact = false, framed = false }: { compact?: boolean; framed?: boolean }) {
  if (compact) return <BrandMark className="size-8 shrink-0" />;
  if (framed)
    return (
      <div className="w-full rounded-xl border border-border/80 bg-muted/70 p-1">
        <div className="flex items-center justify-center rounded-lg border border-border/70 bg-card px-3 py-2.5 shadow-xs">
          <IttehadLogo className="h-9 w-auto shrink-0" />
        </div>
        <div className="flex items-center justify-between gap-2 px-2 pt-1.5 pb-0.5">
          <span className="label-mono truncate text-[10.5px]">{tr("Iron & Hardware Store")}</span>
          <span className="label-mono shrink-0 text-[10.5px] text-foreground/60">{tr("BMS")}</span>
        </div>
      </div>
    );
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <IttehadLogo className="h-10 w-auto shrink-0" />
      <div className="label-mono truncate ps-1 text-[10.5px]">{tr("Business Management System")}</div>
    </div>
  );
}
