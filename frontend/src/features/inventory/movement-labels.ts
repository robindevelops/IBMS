import type { MovementType, StockMovement } from "@/types/domain";

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  OPENING: "Opening stock",
  PURCHASE: "Purchase",
  SALE: "Sale",
  SALE_RETURN: "Sales return",
  PURCHASE_RETURN: "Purchase return",
  ADJUSTMENT: "Adjustment",
  CANCELLATION: "Cancellation",
  MACHINE_USE: "Machine use",
};

/** Link to the document that caused a stock movement. */
export function movementHref(m: Pick<StockMovement, "sourceType" | "sourceId">): string | null {
  switch (m.sourceType) {
    case "PURCHASE":
      return `/purchases/${m.sourceId}`;
    case "SALES_INVOICE":
      return `/sales/invoices/${m.sourceId}`;
    case "SALES_RETURN":
      return "/sales/returns";
    case "PURCHASE_RETURN":
      return "/purchases/returns";
    case "STOCK_ADJUSTMENT":
      return "/inventory/adjustments";
    default:
      return null;
  }
}

export const ADJUSTMENT_REASON_LABELS = {
  DAMAGE: "Damaged",
  WASTAGE: "Cutting wastage",
  COUNT: "Physical count difference",
  FOUND: "Found / excess",
  THEFT: "Theft / missing",
  OTHER: "Other",
} as const;
