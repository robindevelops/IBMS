import { describe, expect, it } from "vitest";
import { periodFromParams, rangeLabel, resolvePeriod } from "./period";
import { buildXlsx, crc32 } from "./xlsx";

describe("report periods", () => {
  const today = "2026-12-14"; // a Monday
  it("resolves each preset against today", () => {
    expect(resolvePeriod("today", today)).toEqual({ from: today, to: today });
    expect(resolvePeriod("this_week", today)).toEqual({ from: "2026-12-14", to: today });
    expect(resolvePeriod("this_week", "2026-12-13")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(resolvePeriod("this_month", today)).toEqual({ from: "2026-12-01", to: today });
    expect(resolvePeriod("last_month", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolvePeriod("last_month", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(resolvePeriod("this_quarter", today)).toEqual({ from: "2026-10-01", to: today });
    expect(resolvePeriod("this_year", today)).toEqual({ from: "2026-01-01", to: today });
    expect(resolvePeriod("last_year", today)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });

  it("reads the period from the address, recognising presets and rejecting bad ranges", () => {
    expect(periodFromParams(new URLSearchParams("period=last_year"), today).preset).toBe("last_year");
    expect(periodFromParams(new URLSearchParams("from=2026-11-01&to=2026-11-30"), today)).toEqual({ preset: "last_month", range: { from: "2026-11-01", to: "2026-11-30" } });
    expect(periodFromParams(new URLSearchParams("from=2026-03-02&to=2026-04-09"), today).preset).toBe("custom");
    expect(periodFromParams(new URLSearchParams("from=2026-05-01&to=2026-04-01"), today).preset).toBe("this_month");
  });

  it("labels whole months and years plainly", () => {
    expect(rangeLabel({ from: "2026-11-01", to: "2026-11-30" })).toBe("November 2026");
    expect(rangeLabel({ from: "2025-01-01", to: "2025-12-31" })).toBe("2025");
    expect(rangeLabel({ from: "2026-12-01", to: "2026-12-14" })).toBe("1 Dec 2026 – 14 Dec 2026");
  });
});

describe("Excel writer", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789")).toString(16)).toBe("cbf43926");
  });

  it("produces a zip with the workbook parts, escaping text", () => {
    const bytes = buildXlsx([{ name: "Sheet/One", rows: [["Customer", "Amount"], ["A & B <Ltd>", 1500.5]], moneyCols: [1] }]);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("xl/workbook.xml");
    expect(text).toContain("A &amp; B &lt;Ltd&gt;");
    expect(text).toContain('name="Sheet One"');
    expect(text).toContain("<v>1500.5</v>");
  });
});
