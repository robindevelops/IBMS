"use client";

import { forwardRef, useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * NumberInput: a controlled numeric field that lets the user type freely
 * ("0.", "", "12.5") while the parent only ever receives a valid number.
 * Empty input is reported as 0. Negative values are rejected unless allowed.
 */
export const NumberInput = forwardRef<
  HTMLInputElement,
  Omit<ComponentProps<"input">, "value" | "onChange" | "type"> & {
    value: number | null;
    onValueChange: (value: number) => void;
    allowNegative?: boolean;
    decimals?: number;
  }
>(function NumberInput({ value, onValueChange, allowNegative = false, decimals = 2, className, ...props }, ref) {
  const [text, setText] = useState(() => (value == null || value === 0 ? "" : String(value)));
  const [lastValue, setLastValue] = useState(value);

  // Sync when the parent changes the value (e.g. auto-calculated weight), not while typing.
  if (value !== lastValue) {
    setLastValue(value);
    const parsed = text === "" ? 0 : Number(text);
    if (parsed !== value) setText(value == null || value === 0 ? "" : String(value));
  }

  return (
    <Input
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={cn("num", className)}
      value={text}
      onChange={(e) => {
        const raw = e.target.value.replace(/,/g, "");
        const pattern = allowNegative ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
        if (!pattern.test(raw)) return;
        const [, frac = ""] = raw.split(".");
        if (frac.length > decimals) return;
        setText(raw);
        const n = raw === "" || raw === "-" || raw === "." ? 0 : Number(raw);
        if (Number.isFinite(n)) {
          setLastValue(n);
          onValueChange(n);
        }
      }}
      onFocus={(e) => e.currentTarget.select()}
      {...props}
    />
  );
});
