import { afterEach, describe, expect, it } from "vitest";
import { setCurrentLanguage, tr } from "./core";
import { UR } from "./ur";

afterEach(() => setCurrentLanguage("en"));

describe("tr", () => {
  it("shows the English text in English", () => {
    expect(tr("New bill")).toBe("New bill");
  });
  it("shows the Urdu text in Urdu", () => {
    setCurrentLanguage("ur");
    expect(tr("New bill")).toBe(UR["New bill"]);
  });
  it("falls back to English when there is no Urdu yet", () => {
    setCurrentLanguage("ur");
    expect(tr("Some text with no translation")).toBe("Some text with no translation");
  });
  it("leaves data that is not text alone", () => {
    setCurrentLanguage("ur");
    expect(tr(1250)).toBe(1250);
    expect(tr(null)).toBe(null);
  });
  it("fills placeholders", () => {
    expect(tr("Bill {n} saved", { n: "26-0001" })).toBe("Bill 26-0001 saved");
  });
  it("has no empty Urdu entries", () => {
    expect(Object.entries(UR).filter(([, v]) => !v.trim())).toEqual([]);
  });
});

describe("tr with numbers inside", () => {
  it("translates counts", () => {
    setCurrentLanguage("ur");
    expect(tr("37 customers")).toBe("37 گاہک");
    expect(tr("1 bill")).toBe("1 بل");
  });
  it("keeps a date in one piece inside Urdu text", () => {
    setCurrentLanguage("ur");
    expect(tr("From 01 Dec 2026")).toBe("⁨01 Dec 2026⁩ سے");
  });
  it("translates the inner word too", () => {
    setCurrentLanguage("ur");
    expect(tr("Sort by Date")).toBe(`${UR["Date"]} کے حساب سے ترتیب`);
  });
});
