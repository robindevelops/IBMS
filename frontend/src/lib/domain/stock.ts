import type { DataState } from "@/lib/data/state";
import type { ISODate, Product, StockMovement } from "@/types/domain";
import { landedUnitCost } from "./invoice";
import { round2, roundTo } from "./money";

/**
 * Stock is never stored as an editable number. Stock on hand is the sum of
 * movements, and every movement points at the document that caused it
 * (database rule: stock balance = Σ stock_movements).
 */
export function deriveMovements(state: DataState): StockMovement[] {
  const productById = new Map(state.products.map((p) => [p.id, p]));
  const isStock = (id: string) => productById.get(id)?.kind === "STOCK";
  const out: StockMovement[] = [];

  for (const o of state.openingStock) {
    out.push({
      id: `mv-open-${o.productId}-${o.warehouseId}`,
      date: o.date,
      productId: o.productId,
      warehouseId: o.warehouseId,
      type: "OPENING",
      qty: o.qty,
      weightKg: o.weightKg,
      unitCost: o.unitCost,
      sourceType: "OPENING",
      sourceId: "opening",
      sourceNumber: "OPENING",
      note: "Opening stock at go-live",
    });
  }

  for (const p of state.purchases) {
    if (p.status === "DRAFT") continue;
    for (const line of p.lines) {
      if (!isStock(line.productId)) continue;
      const cost = landedUnitCost(p, line);
      out.push({
        id: `mv-${line.id}`,
        date: p.date,
        productId: line.productId,
        warehouseId: p.warehouseId,
        type: "PURCHASE",
        qty: line.qty,
        weightKg: line.weightKg,
        unitCost: cost,
        sourceType: "PURCHASE",
        sourceId: p.id,
        sourceNumber: p.number,
        note: `Bill ${p.supplierBillNo}`,
      });
      if (p.status === "CANCELLED") {
        out.push({
          id: `mv-${line.id}-rev`,
          date: p.date,
          productId: line.productId,
          warehouseId: p.warehouseId,
          type: "CANCELLATION",
          qty: -line.qty,
          weightKg: line.weightKg == null ? null : -line.weightKg,
          unitCost: cost,
          sourceType: "PURCHASE",
          sourceId: p.id,
          sourceNumber: p.number,
          note: "Purchase cancelled (reversal)",
        });
      }
    }
  }

  for (const r of state.purchaseReturns) {
    const purchase = state.purchases.find((p) => p.id === r.purchaseId);
    r.lines.forEach((line, i) => {
      if (!isStock(line.productId)) return;
      out.push({
        id: `mv-${r.id}-${i}`,
        date: r.date,
        productId: line.productId,
        warehouseId: purchase?.warehouseId ?? "wh-shop",
        type: "PURCHASE_RETURN",
        qty: -line.qty,
        weightKg: null,
        unitCost: line.unitPrice,
        sourceType: "PURCHASE_RETURN",
        sourceId: r.id,
        sourceNumber: r.number,
        note: r.reason,
      });
    });
  }

  for (const inv of state.salesInvoices) {
    if (inv.status === "DRAFT") continue;
    for (const line of inv.lines) {
      if (!isStock(line.productId)) continue;
      out.push({
        id: `mv-${line.id}`,
        date: inv.date,
        productId: line.productId,
        warehouseId: inv.warehouseId,
        type: "SALE",
        qty: -line.qty,
        weightKg: line.weightKg == null ? null : -line.weightKg,
        unitCost: line.unitCost,
        sourceType: "SALES_INVOICE",
        sourceId: inv.id,
        sourceNumber: inv.number,
        note: inv.customerName,
      });
      if (inv.status === "CANCELLED") {
        out.push({
          id: `mv-${line.id}-rev`,
          date: inv.date,
          productId: line.productId,
          warehouseId: inv.warehouseId,
          type: "CANCELLATION",
          qty: line.qty,
          weightKg: line.weightKg,
          unitCost: line.unitCost,
          sourceType: "SALES_INVOICE",
          sourceId: inv.id,
          sourceNumber: inv.number,
          note: "Invoice cancelled (reversal)",
        });
      }
    }
  }

  for (const r of state.salesReturns) {
    const inv = state.salesInvoices.find((i) => i.id === r.invoiceId);
    r.lines.forEach((line, i) => {
      if (!isStock(line.productId)) return;
      out.push({
        id: `mv-${r.id}-${i}`,
        date: r.date,
        productId: line.productId,
        warehouseId: inv?.warehouseId ?? "wh-shop",
        type: "SALE_RETURN",
        qty: line.qty,
        weightKg: null,
        unitCost: line.unitCost,
        sourceType: "SALES_RETURN",
        sourceId: r.id,
        sourceNumber: r.number,
        note: r.reason,
      });
    });
  }

  for (const adj of state.adjustments) {
    if (adj.status !== "POSTED") continue;
    adj.lines.forEach((line, i) => {
      const product = productById.get(line.productId);
      out.push({
        id: `mv-${adj.id}-${i}`,
        date: adj.date,
        productId: line.productId,
        warehouseId: adj.warehouseId,
        type: "ADJUSTMENT",
        qty: line.qty,
        weightKg: line.weightKg,
        unitCost: product?.avgCost ?? 0,
        sourceType: "STOCK_ADJUSTMENT",
        sourceId: adj.id,
        sourceNumber: adj.number,
        note: `${adj.reason.toLowerCase()} — ${adj.notes}`,
      });
    });
  }

  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export interface StockLevel {
  qty: number;
  weightKg: number;
}

/** Stock on hand per product (all warehouses), optionally as of a date. */
export function stockByProduct(movements: readonly StockMovement[], asOf?: ISODate): Map<string, StockLevel> {
  const map = new Map<string, StockLevel>();
  for (const m of movements) {
    if (asOf && m.date > asOf) continue;
    const cur = map.get(m.productId) ?? { qty: 0, weightKg: 0 };
    cur.qty = roundTo(cur.qty + m.qty, 4);
    cur.weightKg = roundTo(cur.weightKg + (m.weightKg ?? 0), 3);
    map.set(m.productId, cur);
  }
  return map;
}

/** Stock on hand per product per warehouse. Key: `${productId}|${warehouseId}` */
export function stockByProductWarehouse(movements: readonly StockMovement[]): Map<string, StockLevel> {
  const map = new Map<string, StockLevel>();
  for (const m of movements) {
    const key = `${m.productId}|${m.warehouseId}`;
    const cur = map.get(key) ?? { qty: 0, weightKg: 0 };
    cur.qty = roundTo(cur.qty + m.qty, 4);
    cur.weightKg = roundTo(cur.weightKg + (m.weightKg ?? 0), 3);
    map.set(key, cur);
  }
  return map;
}

export type StockStatus = "OUT" | "LOW" | "OK";

export function stockStatus(product: Pick<Product, "minStock">, qty: number): StockStatus {
  if (qty <= 0) return "OUT";
  if (qty <= product.minStock) return "LOW";
  return "OK";
}

/** Inventory value at moving-average cost. */
export function stockValue(product: Pick<Product, "avgCost">, qty: number): number {
  return round2(Math.max(qty, 0) * product.avgCost);
}

/**
 * Theoretical weight of a steel sheet/plate in kg:
 * length (m) × width (m) × thickness (m) × 7,850 kg/m³ (density of mild steel).
 * The real weight varies by mill tolerance, which is why actual weight is recorded per movement.
 */
export function theoreticalSheetWeightKg(lengthFt: number, widthFt: number, thicknessMm: number): number {
  const FT_TO_M = 0.3048;
  return round2(lengthFt * FT_TO_M * widthFt * FT_TO_M * (thicknessMm / 1000) * 7850);
}

/** Moving-average cost after receiving stock. */
export function movingAverageCost(oldQty: number, oldAvg: number, receivedQty: number, receivedUnitCost: number): number {
  const totalQty = oldQty + receivedQty;
  if (totalQty <= 0) return receivedUnitCost;
  return roundTo((oldQty * oldAvg + receivedQty * receivedUnitCost) / totalQty, 4);
}
