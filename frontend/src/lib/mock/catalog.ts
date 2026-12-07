/**
 * FICTIONAL DEMO DATA — not Ittehad's real products, prices or stock.
 * Prices are illustrative only. Replace with real data through the import
 * process once the backend exists (documentation/02-business-workflows.md §12).
 */
import type { Category, Product, Unit, UnitCode, Warehouse } from "@/types/domain";
import { theoreticalSheetWeightKg } from "@/lib/domain/stock";

export const UNITS: Unit[] = [
  { code: "SHEET", name: "Sheet", dimension: "COUNT" },
  { code: "PCS", name: "Pieces", dimension: "COUNT" },
  { code: "SET", name: "Set", dimension: "COUNT" },
  { code: "BUNDLE", name: "Bundle", dimension: "COUNT" },
  { code: "KG", name: "Kilogram", dimension: "MASS" },
  { code: "TON", name: "Ton (1,000 kg)", dimension: "MASS" },
  { code: "FT", name: "Feet", dimension: "LENGTH" },
  { code: "M", name: "Meter", dimension: "LENGTH" },
];

export const CATEGORIES: Category[] = [
  { id: "cat-sheets", name: "Iron Sheets & Plates", parentId: null, salesAccountCode: "4100", description: "Flat steel sold by sheet or by weight", attributes: ["thickness", "gauge", "width", "length", "weight", "material"] },
  { id: "cat-gp", name: "GP / Galvanized Sheets", parentId: "cat-sheets", salesAccountCode: "4100", description: "Zinc-coated sheets, priced per sheet", attributes: ["thickness", "gauge", "width", "length", "weight", "material"] },
  { id: "cat-cr", name: "CR Sheets", parentId: "cat-sheets", salesAccountCode: "4100", description: "Cold-rolled sheets, priced per sheet", attributes: ["thickness", "gauge", "width", "length", "weight", "material"] },
  { id: "cat-ms", name: "MS Plates", parentId: "cat-sheets", salesAccountCode: "4100", description: "Mild steel plates, priced per kg", attributes: ["thickness", "width", "length", "weight", "material"] },
  { id: "cat-chequered", name: "Chequered Plates", parentId: "cat-sheets", salesAccountCode: "4100", description: "Anti-slip floor plates for trailer decks", attributes: ["thickness", "width", "length", "weight", "material"] },
  { id: "cat-trailer", name: "Trailer Body Parts", parentId: null, salesAccountCode: "4110", description: "Parts for 22-wheeler trailers and container bodies", attributes: ["material", "weight"] },
  { id: "cat-tr-coupling", name: "Coupling & Landing", parentId: "cat-trailer", salesAccountCode: "4110", description: "King pins, landing gear", attributes: ["material", "weight"] },
  { id: "cat-tr-locks", name: "Locks, Hinges & Fittings", parentId: "cat-trailer", salesAccountCode: "4110", description: "Twist locks, door gear, hooks", attributes: ["material", "weight"] },
  { id: "cat-tr-suspension", name: "Suspension & Brakes", parentId: "cat-trailer", salesAccountCode: "4110", description: "Hangers, U-bolts, equalizers, brake chambers", attributes: ["material", "weight"] },
  { id: "cat-tr-lights", name: "Lights & Body Accessories", parentId: "cat-trailer", salesAccountCode: "4110", description: "Lamps, mudguards, toolboxes", attributes: ["material"] },
  { id: "cat-sections", name: "Steel Sections & Pipes", parentId: null, salesAccountCode: "4120", description: "Angles, channels, flats and pipes, stocked by feet", attributes: ["thickness", "length", "weight", "material"] },
  { id: "cat-hardware", name: "Hardware & Consumables", parentId: null, salesAccountCode: "4120", description: "Welding rods, discs, fasteners, paint", attributes: ["weight"] },
  { id: "cat-services", name: "Press Machine Services", parentId: null, salesAccountCode: "4200", description: "Service items used to bill press machine jobs", attributes: [] },
];

export const WAREHOUSES: Warehouse[] = [
  { id: "wh-shop", code: "MAIN", name: "Main Shop", kind: "SHOP", address: "Shop premises (demo)", isActive: true },
  { id: "wh-godown", code: "GDN", name: "Godown", kind: "GODOWN", address: "Storage godown (demo)", isActive: true },
  { id: "wh-damaged", code: "DMG", name: "Damaged Stock Area", kind: "DAMAGED", address: "Inside main shop", isActive: true },
];

type SeedProduct = Omit<Product, "id" | "barcode" | "description" | "isActive" | "kind"> & Partial<Pick<Product, "description" | "kind">>;

const products: SeedProduct[] = [];

/* ---------- Sheets: weight computed from dimensions and steel density ---------- */
const GAUGE_MM: Record<string, number> = { "18g": 1.2, "20g": 0.9, "22g": 0.75, "24g": 0.6, "26g": 0.45 };

function sheetPrice(weight: number, ratePerKg: number) {
  return Math.round((weight * ratePerKg) / 10) * 10;
}

function addPerSheet(prefix: string, label: string, categoryId: string, material: string, gauge: string, w: number, l: number, buyKg: number, sellKg: number, supplierId: string, min: number) {
  const mm = GAUGE_MM[gauge];
  const weight = theoreticalSheetWeightKg(l, w, mm);
  const buy = sheetPrice(weight, buyKg);
  products.push({
    sku: `${prefix}-${gauge.toUpperCase()}-${w}X${l}`,
    name: `${label} ${gauge} ${w}×${l} ft`,
    categoryId,
    brand: "",
    material,
    thicknessMm: mm,
    gauge,
    widthFt: w,
    lengthFt: l,
    weightKgPerUnit: weight,
    stockUnit: "SHEET",
    tracksWeight: true,
    priceBasis: "UNIT",
    purchasePrice: buy,
    sellingPrice: sheetPrice(weight, sellKg),
    avgCost: buy,
    minStock: min,
    defaultWarehouseId: "wh-shop",
    supplierId,
  });
}

for (const [gauge, sizes] of Object.entries({ "18g": [[4, 8]], "20g": [[4, 8], [4, 10]], "22g": [[4, 8], [4, 10]], "24g": [[4, 8], [4, 10]], "26g": [[4, 8]] })) {
  for (const [w, l] of sizes) addPerSheet("GP", "GP Sheet", "cat-gp", "Galvanized steel (GP)", gauge, w, l, 292, 318, "sup-1", gauge === "26g" ? 20 : 30);
}
for (const gauge of ["18g", "20g", "22g"]) addPerSheet("CR", "CR Sheet", "cat-cr", "Cold-rolled steel (CR)", gauge, 4, 8, 305, 332, "sup-2", 20);

function addPerKgPlate(prefix: string, label: string, categoryId: string, material: string, mm: number, buyKg: number, sellKg: number, supplierId: string, min: number) {
  const weight = theoreticalSheetWeightKg(8, 4, mm);
  products.push({
    sku: `${prefix}-${String(mm).replace(".", "")}MM-4X8`,
    name: `${label} ${mm} mm 4×8 ft`,
    categoryId,
    brand: "",
    material,
    thicknessMm: mm,
    gauge: "",
    widthFt: 4,
    lengthFt: 8,
    weightKgPerUnit: weight,
    stockUnit: "SHEET",
    tracksWeight: true,
    priceBasis: "KG",
    purchasePrice: buyKg,
    sellingPrice: sellKg,
    avgCost: Math.round(weight * buyKg),
    minStock: min,
    defaultWarehouseId: "wh-shop",
    supplierId,
  });
}
for (const mm of [2, 3, 4, 5, 6, 8, 10]) addPerKgPlate("MS", "MS Plate", "cat-ms", "Mild steel (MS)", mm, 252, 274, "sup-3", mm >= 8 ? 6 : 12);
for (const mm of [3, 4, 5]) addPerKgPlate("CHQ", "Chequered Plate", "cat-chequered", "Mild steel, chequered", mm, 266, 292, "sup-3", 10);

/* ---------- Trailer body parts ---------- */
const parts: Array<[string, string, string, UnitCode, number, number, number, number | null, string]> = [
  // sku, name, category, unit, buy, sell, min, weight kg, supplier
  ["TR-KP-2", "King Pin 2\" (bolt-on)", "cat-tr-coupling", "PCS", 8500, 11000, 4, 9.5, "sup-4"],
  ["TR-KP-35", "King Pin 3.5\" heavy duty", "cat-tr-coupling", "PCS", 14500, 18500, 3, 16, "sup-4"],
  ["TR-LG-SET", "Landing Gear Set (2-speed)", "cat-tr-coupling", "SET", 68000, 82000, 2, 95, "sup-4"],
  ["TR-TL-STD", "Twist Lock (container)", "cat-tr-locks", "PCS", 2800, 3600, 16, 2.1, "sup-4"],
  ["TR-DLR-SET", "Container Door Lock Rod Set", "cat-tr-locks", "SET", 6500, 8200, 6, 7.5, "sup-5"],
  ["TR-HNG-HD", "Door Hinge, heavy duty", "cat-tr-locks", "PCS", 950, 1300, 20, 1.2, "sup-5"],
  ["TR-RH", "Rope Hook (weld-on)", "cat-tr-locks", "PCS", 180, 280, 60, 0.3, "sup-5"],
  ["TR-CC", "Corner Casting", "cat-tr-locks", "PCS", 3900, 5100, 8, 10, "sup-4"],
  ["TR-LSH", "Leaf Spring Hanger", "cat-tr-suspension", "PCS", 1800, 2400, 12, 3.4, "sup-6"],
  ["TR-UB-78", "U-Bolt Set 7/8\"", "cat-tr-suspension", "SET", 1600, 2100, 16, 2.8, "sup-6"],
  ["TR-EQ", "Equalizer Rocker", "cat-tr-suspension", "PCS", 4200, 5400, 6, 6.2, "sup-6"],
  ["TR-ABC-3030", "Air Brake Chamber T30/30", "cat-tr-suspension", "PCS", 11500, 14500, 4, 7.8, "sup-6"],
  ["TR-TLS-LED", "Tail Lamp Set LED 24V", "cat-tr-lights", "SET", 5200, 6800, 6, null, "sup-7"],
  ["TR-SML", "Side Marker Lamp 24V", "cat-tr-lights", "PCS", 650, 950, 30, null, "sup-7"],
  ["TR-MG", "Mudguard, steel", "cat-tr-lights", "PCS", 3200, 4300, 8, 6, "sup-5"],
  ["TR-TB-24", "Toolbox, steel 24\"", "cat-tr-lights", "PCS", 9500, 12500, 3, 18, "sup-5"],
  ["TR-SWC", "Spare Wheel Carrier", "cat-tr-lights", "PCS", 7800, 9900, 3, 22, "sup-5"],
];
for (const [sku, name, categoryId, unit, buy, sell, min, weight, supplierId] of parts) {
  products.push({
    sku,
    name,
    categoryId,
    brand: "",
    material: weight ? "Forged / fabricated steel" : "Electrical",
    thicknessMm: null,
    gauge: "",
    widthFt: null,
    lengthFt: null,
    weightKgPerUnit: weight,
    stockUnit: unit,
    tracksWeight: false,
    priceBasis: "UNIT",
    purchasePrice: buy,
    sellingPrice: sell,
    avgCost: buy,
    minStock: min,
    defaultWarehouseId: "wh-shop",
    supplierId,
  });
}

/* ---------- Sections: stocked in feet, sold by weight ---------- */
const sections: Array<[string, string, number, number, number]> = [
  // sku, name, kg per ft, thickness mm, min ft
  ["SEC-ANG-2X2", "MS Angle 2\"×2\"×1/4\"", 1.45, 6, 400],
  ["SEC-ANG-15", "MS Angle 1.5\"×1.5\"×3/16\"", 0.82, 5, 400],
  ["SEC-CH-4X2", "MS Channel 4\"×2\"", 2.45, 5, 200],
  ["SEC-CH-6X3", "MS Channel 6\"×3\"", 3.7, 6, 160],
  ["SEC-FB-2", "MS Flat Bar 2\"×1/4\"", 0.77, 6, 300],
  ["SEC-SQP-15", "Square Pipe 1.5\"×1.5\" 16g", 0.55, 1.6, 400],
];
for (const [sku, name, kgPerFt, mm, min] of sections) {
  products.push({
    sku,
    name,
    categoryId: "cat-sections",
    brand: "",
    material: "Mild steel (MS)",
    thicknessMm: mm,
    gauge: "",
    widthFt: null,
    lengthFt: 20,
    weightKgPerUnit: kgPerFt,
    stockUnit: "FT",
    tracksWeight: true,
    priceBasis: "KG",
    purchasePrice: 248,
    sellingPrice: 272,
    avgCost: Math.round(kgPerFt * 248 * 100) / 100,
    minStock: min,
    defaultWarehouseId: "wh-shop",
    supplierId: "sup-8",
  });
}

/* ---------- Hardware & consumables ---------- */
const hardware: Array<[string, string, UnitCode, number, number, number, string]> = [
  ["HW-WR-325", "Welding Rod 3.25 mm (E6013)", "KG", 620, 780, 40, "sup-9"],
  ["HW-CD-14", "Cutting Disc 14\"", "PCS", 450, 650, 40, "sup-9"],
  ["HW-GD-4", "Grinding Disc 4\"", "PCS", 90, 140, 100, "sup-9"],
  ["HW-NB-M16", "Nut Bolt M16×60 (zinc)", "KG", 520, 680, 30, "sup-9"],
  ["HW-RIV-38", "Rivets 3/8\" (steel)", "KG", 480, 620, 25, "sup-9"],
  ["HW-PRM-4L", "Red Oxide Primer 4 L", "PCS", 2600, 3200, 15, "sup-10"],
];
for (const [sku, name, unit, buy, sell, min, supplierId] of hardware) {
  products.push({
    sku,
    name,
    categoryId: "cat-hardware",
    brand: "",
    material: "",
    thicknessMm: null,
    gauge: "",
    widthFt: null,
    lengthFt: null,
    weightKgPerUnit: unit === "KG" ? 1 : null,
    stockUnit: unit,
    tracksWeight: false,
    priceBasis: "UNIT",
    purchasePrice: buy,
    sellingPrice: sell,
    avgCost: buy,
    minStock: min,
    defaultWarehouseId: "wh-shop",
    supplierId,
  });
}

export const PRODUCTS: Product[] = products.map((p, i) => ({
  id: `prd-${i + 1}`,
  barcode: p.categoryId.startsWith("cat-tr") || p.categoryId === "cat-hardware" ? `8960000${String(1000 + i).padStart(6, "0")}` : "",
  description: p.description ?? "",
  isActive: true,
  kind: "STOCK",
  ...p,
}));

/** Service products used to bill press machine jobs (one per machine). */
export const SERVICE_PRODUCTS: Product[] = [1, 2, 3].map((n) => ({
  id: `svc-press-${n}`,
  sku: `SVC-PRESS-${n}`,
  barcode: "",
  name: `Press ${n} machine service`,
  categoryId: "cat-services",
  brand: "",
  description: "Billing item for press machine job work",
  material: "",
  thicknessMm: null,
  gauge: "",
  widthFt: null,
  lengthFt: null,
  weightKgPerUnit: null,
  stockUnit: "PCS",
  tracksWeight: false,
  priceBasis: "UNIT",
  purchasePrice: 0,
  sellingPrice: 0,
  avgCost: 0,
  minStock: 0,
  defaultWarehouseId: "wh-shop",
  supplierId: null,
  kind: "SERVICE",
  machineId: `mch-${n}`,
  isActive: true,
}));
