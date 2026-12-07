import { describe, expect, it } from "vitest";
import { calculateTotals, landedUnitCost, lineGross, lineNet, lineTax, percentToAmount, purchaseTotals } from "./invoice";
import type { PricedLine } from "./invoice";
import { round2 } from "./money";

const line = (overrides: Partial<PricedLine> = {}): PricedLine => ({
  qty: 1,
  weightKg: null,
  priceBasis: "UNIT",
  unitPrice: 0,
  discount: 0,
  taxRate: 0,
  ...overrides,
});

describe("round2", () => {
  it("rounds half away from zero to paisa", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });
});

describe("line arithmetic", () => {
  it("prices per stock unit", () => {
    expect(lineGross(line({ qty: 10, unitPrice: 6000 }))).toBe(60000);
  });

  it("prices per kg using the recorded weight, not the quantity", () => {
    expect(lineGross(line({ qty: 2, weightKg: 140.25, priceBasis: "KG", unitPrice: 274 }))).toBe(38428.5);
  });

  it("treats a missing weight on a per-kg line as zero", () => {
    expect(lineGross(line({ qty: 2, weightKg: null, priceBasis: "KG", unitPrice: 274 }))).toBe(0);
  });

  it("never lets a discount exceed the line value or go negative", () => {
    expect(lineNet(line({ qty: 1, unitPrice: 500, discount: 800 }))).toBe(0);
    expect(lineNet(line({ qty: 1, unitPrice: 500, discount: -50 }))).toBe(500);
  });

  it("calculates tax on the discounted amount", () => {
    expect(lineTax(line({ qty: 2, unitPrice: 1000, discount: 200, taxRate: 18 }))).toBe(324);
  });
});

describe("calculateTotals", () => {
  it("combines lines, invoice discount, tax and charges", () => {
    const totals = calculateTotals({
      lines: [line({ qty: 10, unitPrice: 6000 }), line({ qty: 4, unitPrice: 1200, discount: 240 })],
      invoiceDiscount: 500,
      charges: 300,
    });
    expect(totals.gross).toBe(64800);
    expect(totals.lineDiscounts).toBe(240);
    expect(totals.invoiceDiscount).toBe(500);
    expect(totals.totalDiscount).toBe(740);
    expect(totals.netBeforeTax).toBe(64060);
    expect(totals.charges).toBe(300);
    expect(totals.grandTotal).toBe(64360);
  });

  it("caps the invoice discount at the net line value", () => {
    const totals = calculateTotals({ lines: [line({ qty: 1, unitPrice: 1000 })], invoiceDiscount: 5000, charges: 0 });
    expect(totals.invoiceDiscount).toBe(1000);
    expect(totals.grandTotal).toBe(0);
  });

  it("returns zeros for an empty invoice", () => {
    const totals = calculateTotals({ lines: [], invoiceDiscount: 0, charges: 0 });
    expect(totals.grandTotal).toBe(0);
    expect(totals.totalQty).toBe(0);
  });

  it("is the sum of rounded lines (no floating point drift)", () => {
    const lines = Array.from({ length: 30 }, () => line({ qty: 3, unitPrice: 0.1 }));
    expect(calculateTotals({ lines, invoiceDiscount: 0, charges: 0 }).grandTotal).toBe(9);
  });
});

describe("percentToAmount", () => {
  it("converts a percentage discount to rupees", () => {
    expect(percentToAmount(64800, 2.5)).toBe(1620);
  });
});

describe("purchase landed cost", () => {
  it("allocates freight to lines by value", () => {
    const purchase = {
      freight: 10000,
      lines: [
        { id: "a", productId: "p1", qty: 100, weightKg: null, priceBasis: "UNIT" as const, unitPrice: 4000, discount: 0 },
        { id: "b", productId: "p2", qty: 50, weightKg: null, priceBasis: "UNIT" as const, unitPrice: 2000, discount: 0 },
      ],
    };
    expect(purchaseTotals(purchase)).toEqual({ goods: 500000, freight: 10000, grandTotal: 510000 });
    // line a = 400,000 (80%) → 8,000 freight → 408,000 / 100
    expect(landedUnitCost(purchase, purchase.lines[0])).toBe(4080);
    // line b = 100,000 (20%) → 2,000 freight → 102,000 / 50
    expect(landedUnitCost(purchase, purchase.lines[1])).toBe(2040);
  });
});

import { amountInWords } from "./format";

describe("amountInWords", () => {
  it("uses the lakh/crore system", () => {
    expect(amountInWords(125430.5)).toBe("Rupees One Lakh Twenty Five Thousand Four Hundred Thirty and Fifty Paisa Only");
    expect(amountInWords(0)).toBe("Rupees Zero Only");
    expect(amountInWords(12_00_00_000)).toBe("Rupees Twelve Crore Only");
    expect(amountInWords(1001)).toBe("Rupees One Thousand One Only");
  });
});
