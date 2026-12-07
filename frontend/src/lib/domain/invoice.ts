import type { PurchaseInvoice, PurchaseLine, SalesInvoice, SalesInvoiceLine } from "@/types/domain";
import { round2, sum } from "./money";

/**
 * Invoice arithmetic. Pure functions, unit-tested in invoice.test.ts.
 *
 * Rules (to be confirmed with the accountant, see documentation/02-business-workflows.md):
 * 1. Line gross  = qty × price          (price per stock unit), or
 *                  weightKg × price     (price per kg, for weight-tracked products)
 * 2. Line net    = gross − line discount (discount can't exceed gross)
 * 3. Line tax    = line net × tax rate
 * 4. Grand total = Σ line net − invoice discount + Σ tax + charges
 * Every intermediate value is rounded to paisa, and the invoice total is the sum of rounded lines.
 */

export type PricedLine = Pick<SalesInvoiceLine, "qty" | "weightKg" | "priceBasis" | "unitPrice" | "discount" | "taxRate">;

export function lineGross(line: Pick<PricedLine, "qty" | "weightKg" | "priceBasis" | "unitPrice">): number {
  const base = line.priceBasis === "KG" ? (line.weightKg ?? 0) : line.qty;
  return round2(base * line.unitPrice);
}

export function lineNet(line: PricedLine): number {
  const gross = lineGross(line);
  return round2(gross - Math.min(Math.max(line.discount, 0), gross));
}

export function lineTax(line: PricedLine): number {
  return round2((lineNet(line) * line.taxRate) / 100);
}

export function lineTotal(line: PricedLine): number {
  return round2(lineNet(line) + lineTax(line));
}

export interface InvoiceTotals {
  gross: number;
  lineDiscounts: number;
  invoiceDiscount: number;
  totalDiscount: number;
  /** Net of all discounts, before tax and charges */
  netBeforeTax: number;
  tax: number;
  charges: number;
  grandTotal: number;
  totalQty: number;
  totalWeightKg: number;
}

export function calculateTotals(input: {
  lines: readonly PricedLine[];
  invoiceDiscount: number;
  charges: number;
}): InvoiceTotals {
  const gross = sum(input.lines, lineGross);
  const netLines = sum(input.lines, lineNet);
  const lineDiscounts = round2(gross - netLines);
  const invoiceDiscount = round2(Math.min(Math.max(input.invoiceDiscount, 0), netLines));
  const tax = sum(input.lines, lineTax);
  const charges = round2(Math.max(input.charges, 0));
  const netBeforeTax = round2(netLines - invoiceDiscount);
  return {
    gross,
    lineDiscounts,
    invoiceDiscount,
    totalDiscount: round2(lineDiscounts + invoiceDiscount),
    netBeforeTax,
    tax,
    charges,
    grandTotal: round2(netBeforeTax + tax + charges),
    totalQty: input.lines.reduce((a, l) => a + l.qty, 0),
    totalWeightKg: round2(input.lines.reduce((a, l) => a + (l.weightKg ?? 0), 0)),
  };
}

export function invoiceTotals(invoice: Pick<SalesInvoice, "lines" | "invoiceDiscount" | "charges">): InvoiceTotals {
  return calculateTotals(invoice);
}

/** Cost of goods sold for an invoice, from the unit cost recorded at posting. */
export function invoiceCost(invoice: Pick<SalesInvoice, "lines">): number {
  return sum(invoice.lines, (l) => l.qty * l.unitCost);
}

/** Convert a discount entered as a percentage into an amount for a given base. */
export function percentToAmount(base: number, percent: number): number {
  return round2((base * percent) / 100);
}

export function purchaseLineTotal(line: PurchaseLine): number {
  return lineNet({ ...line, taxRate: 0 });
}

export function purchaseTotals(purchase: Pick<PurchaseInvoice, "lines" | "freight">) {
  const goods = sum(purchase.lines, purchaseLineTotal);
  const freight = round2(Math.max(purchase.freight, 0));
  return { goods, freight, grandTotal: round2(goods + freight) };
}

/**
 * Landed unit cost of a purchase line: line value plus its share of freight,
 * allocated by line value, divided by quantity.
 */
export function landedUnitCost(purchase: Pick<PurchaseInvoice, "lines" | "freight">, line: PurchaseLine): number {
  const { goods, freight } = purchaseTotals(purchase);
  const value = purchaseLineTotal(line);
  const share = goods > 0 ? (value / goods) * freight : 0;
  return line.qty > 0 ? round2((value + share) / line.qty) : 0;
}
