"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

/**
 * A box the employee signs in with a finger, stylus, trackpad or mouse.
 * Calls onChange with a PNG data URL once something is drawn, or null when cleared.
 * The drawing is cropped to the ink and capped in size before it is sent.
 */
export function SignaturePad({ onChange, className, label = "Employee signs here" }: { onChange: (png: string | null) => void; className?: string; label?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const bounds = useRef<{ minX: number; minY: number; maxX: number; maxY: number } | null>(null);
  const strokes = useRef(0);
  const [empty, setEmpty] = useState(true);

  // Size the canvas to its box at the screen's pixel density, so lines stay sharp.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const rect = c.getBoundingClientRect();
    c.width = Math.round(rect.width * ratio);
    c.height = Math.round(rect.height * ratio);
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2.4;
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const grow = (p: { x: number; y: number }) => {
    const b = bounds.current;
    bounds.current = b ? { minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) } : { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
  };

  const exportPng = () => {
    const c = canvasRef.current;
    const b = bounds.current;
    if (!c || !b) return null;
    const ratio = c.width / c.getBoundingClientRect().width;
    const pad = 8;
    const sx = Math.max(0, (b.minX - pad) * ratio);
    const sy = Math.max(0, (b.minY - pad) * ratio);
    const sw = Math.min(c.width - sx, (b.maxX - b.minX + pad * 2) * ratio);
    const sh = Math.min(c.height - sy, (b.maxY - b.minY + pad * 2) * ratio);
    // Cap the stored image at 600 px wide: plenty for a receipt, small for the database.
    const scale = Math.min(1, 600 / sw);
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(sw * scale));
    out.height = Math.max(1, Math.round(sh * scale));
    const octx = out.getContext("2d")!;
    octx.fillStyle = "#ffffff";
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(c, sx, sy, sw, sh, 0, 0, out.width, out.height);
    return out.toDataURL("image/png");
  };

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = point(e);
    last.current = p;
    grow(p);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.1, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return;
    e.preventDefault();
    const p = point(e);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    grow(p);
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    strokes.current += 1;
    setEmpty(false);
    onChange(exportPng());
  };
  const clear = () => {
    const c = canvasRef.current;
    if (!c) return;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    bounds.current = null;
    strokes.current = 0;
    setEmpty(true);
    onChange(null);
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-border bg-white">
        <canvas
          ref={canvasRef}
          aria-label={tr(label)}
          role="img"
          className="block h-40 w-full cursor-crosshair touch-none"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={up}
          onPointerCancel={up}
        />
        {empty && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">{tr(label)}</span>}
        <span className="pointer-events-none absolute inset-x-6 bottom-6 border-b border-slate-300" />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{tr("Sign with a finger, pen, trackpad or mouse.")}</span>
        <Button type="button" variant="ghost" size="sm" className="h-7" onClick={clear} disabled={empty}>
          <Eraser /> {tr("Clear")}
        </Button>
      </div>
    </div>
  );
}
