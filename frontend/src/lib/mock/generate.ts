/**
 * Deterministic generator for FICTIONAL demo transactions (June – December 2026).
 *
 * Uses a seeded pseudo-random generator so the data is identical on every load and on
 * both server and client renders. Transactions are generated day by day in date order
 * so stock never goes negative and document numbers are sequential.
 */
import type {
  AccountTransfer,
  Expense,
  MachineJob,
  MachineMaintenance,
  Payment,
  PaymentMethod,
  Product,
  PurchaseInvoice,
  PurchaseOrder,
  PurchaseReturn,
  SalesInvoice,
  SalesInvoiceLine,
  SalesReturn,
  StockAdjustment,
} from "@/types/domain";
import type { DataState, OpeningStock } from "@/lib/data/state";
import { DEMO_TODAY, addDays, dayOfWeek } from "@/lib/domain/dates";
import { invoiceTotals, purchaseTotals } from "@/lib/domain/invoice";
import { jobCharge } from "@/lib/domain/machines";
import { round2 } from "@/lib/domain/money";
import { CATEGORIES, PRODUCTS, SERVICE_PRODUCTS, UNITS, WAREHOUSES } from "./catalog";
import {
  CUSTOMERS,
  DEFAULT_SETTINGS,
  EMPLOYEES,
  EXPENSE_CATEGORIES,
  LEDGER_ACCOUNTS,
  MACHINES,
  MONEY_ACCOUNTS,
  ROLES,
  SUPPLIERS,
} from "./organization";

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const START = "2026-06-01";

export function generateSeedState(): DataState {
  const rnd = mulberry32(20261207);
  const int = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min;
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];
  const chance = (p: number) => rnd() < p;

  const products = PRODUCTS.map((p) => ({ ...p }));
  const productById = new Map(products.map((p) => [p.id, p]));
  const stock = new Map<string, number>();
  /** Stock that arrives on a later date (sales returns): applied at the start of that day. */
  const pendingIn = new Map<string, Array<[string, number]>>();

  // ---------- Opening stock (go-live date) ----------
  const openingStock: OpeningStock[] = [];
  for (const p of products) {
    const qty = p.stockUnit === "FT" ? p.minStock * 3 : Math.max(p.minStock * 2 + int(0, p.minStock), 3);
    openingStock.push({ productId: p.id, warehouseId: "wh-shop", qty, weightKg: p.tracksWeight && p.weightKgPerUnit ? round2(qty * p.weightKgPerUnit) : null, unitCost: p.avgCost, date: START });
    stock.set(p.id, qty);
    if (p.categoryId === "cat-gp" || p.categoryId === "cat-ms") {
      const g = int(5, 20);
      openingStock.push({ productId: p.id, warehouseId: "wh-godown", qty: g, weightKg: p.weightKgPerUnit ? round2(g * p.weightKgPerUnit) : null, unitCost: p.avgCost, date: START });
    }
  }

  const salesInvoices: SalesInvoice[] = [];
  const salesReturns: SalesReturn[] = [];
  const purchases: PurchaseInvoice[] = [];
  const purchaseReturns: PurchaseReturn[] = [];
  const payments: Payment[] = [];
  const expenses: Expense[] = [];
  const machineJobs: MachineJob[] = [];
  const adjustments: StockAdjustment[] = [];
  const transfers: AccountTransfer[] = [];
  const cashFlow = new Map<string, number>(MONEY_ACCOUNTS.map((a) => [a.id, a.openingBalance]));

  const custBalance = new Map<string, number>(CUSTOMERS.map((c) => [c.id, c.openingBalance]));
  const supBalance = new Map<string, number>(SUPPLIERS.map((s) => [s.id, s.openingBalance]));
  const creditCustomers = CUSTOMERS.filter((c) => !c.isWalkIn && c.status === "ACTIVE");
  const machineClients = CUSTOMERS.filter((c) => !c.isWalkIn && (c.type === "MACHINE_CLIENT" || c.type === "WORKSHOP" || c.type === "TRAILER_MAKER"));
  const salesStaff = EMPLOYEES.filter((e) => e.department === "SALES" || e.designation === "Shop Manager");

  let invSeq = 0;
  let rvSeq = 0;
  let pvSeq = 0;
  let piSeq = 0;
  let exSeq = 0;
  let jobSeq = 0;
  let srSeq = 0;

  const methodFor = (amount: number): { method: PaymentMethod; accountId: string } => {
    const r = rnd();
    if (amount < 60_000 || r < 0.45) return { method: "CASH", accountId: "acc-cash" };
    if (r < 0.7) return { method: "BANK_TRANSFER", accountId: pick(["acc-bank-1", "acc-bank-2"]) };
    if (r < 0.85) return { method: "CHEQUE", accountId: "acc-bank-1" };
    if (r < 0.95) return { method: "RAAST", accountId: "acc-bank-2" };
    return { method: "JAZZCASH", accountId: "acc-bank-2" };
  };

  const addPayment = (p: Omit<Payment, "id" | "number">) => {
    const isReceipt = p.direction === "RECEIPT";
    const seq = isReceipt ? ++rvSeq : ++pvSeq;
    const payment: Payment = { ...p, id: `pay-${payments.length + 1}`, number: `${isReceipt ? "RV" : "PV"}-2026-${String(seq).padStart(5, "0")}` };
    payments.push(payment);
    cashFlow.set(p.accountId, (cashFlow.get(p.accountId) ?? 0) + (isReceipt ? p.amount : -p.amount));
    return payment;
  };

  /**
   * Account that can actually pay `amount` today: the preferred one if it holds
   * enough, else another bank, else counter cash. null = nobody can pay (the
   * payment is skipped and the bill stays unpaid, as it would in the shop).
   */
  const payFrom = (preferred: string, amount: number): string | null => {
    const order = [preferred, ...["acc-bank-1", "acc-bank-2", "acc-cash"].filter((a) => a !== preferred)];
    const reserve = (id: string) => (id === "acc-cash" ? 20_000 : 50_000);
    return order.find((id) => (cashFlow.get(id) ?? 0) - amount >= reserve(id)) ?? null;
  };
  const disbursementMethod = (accountId: string, preferred: PaymentMethod): PaymentMethod => (accountId === "acc-cash" || accountId === "acc-petty" ? "CASH" : preferred === "CASH" ? "BANK_TRANSFER" : preferred);

  const saleQty = (p: Product) => {
    if (p.stockUnit === "SHEET") return int(1, p.priceBasis === "KG" ? 6 : 18);
    if (p.stockUnit === "FT") return int(1, 8) * 20;
    if (p.stockUnit === "KG") return int(2, 25);
    if (p.stockUnit === "SET") return int(1, 3);
    return int(1, p.sellingPrice > 5000 ? 3 : 12);
  };

  const sellable = products.filter((p) => p.kind === "STOCK");

  // ---------- Day-by-day simulation ----------
  // Seeded stock adjustments; posted ones only apply if the stock is physically there.
  const adjSeed: Array<[string, StockAdjustment["reason"], string, number, string, StockAdjustment["status"]]> = [
    ["2026-07-14", "DAMAGE", "prd-1", -2, "Sheets bent during unloading", "POSTED"],
    ["2026-08-22", "COUNT", "prd-30", -3, "Monthly count variance", "POSTED"],
    ["2026-09-30", "WASTAGE", "prd-17", -1, "Off-cut wastage from cutting to size", "POSTED"],
    ["2026-10-31", "FOUND", "prd-37", 4, "Found in godown during count", "POSTED"],
    ["2026-11-18", "DAMAGE", "prd-34", -1, "Tail lamp lens cracked", "POSTED"],
    ["2026-12-05", "DAMAGE", "prd-3", -3, "Rust on edges — not saleable", "PENDING_APPROVAL"],
    ["2026-12-06", "COUNT", "prd-41", -40, "Count shows 40 ft less than system", "PENDING_APPROVAL"],
  ];
  const adjApplied = new Set<string>();
  /** Purchase bills (by index) that get a partial return two days after receipt. */
  const RETURN_PURCHASE_INDEXES = new Set([6, 25, 60]);

  for (let day = START; day <= DEMO_TODAY; day = addDays(day, 1)) {
    for (const [productId, qty] of pendingIn.get(day) ?? []) stock.set(productId, (stock.get(productId) ?? 0) + qty);
    for (const [date, , productId, qty, , status] of adjSeed) {
      if (date !== day || status !== "POSTED") continue;
      const onHand = stock.get(productId) ?? 0;
      if (onHand + qty < 0) continue;
      stock.set(productId, onHand + qty);
      adjApplied.add(`${date}|${productId}`);
    }
    purchases.forEach((p, idx) => {
      if (!RETURN_PURCHASE_INDEXES.has(idx) || addDays(p.date, 2) !== day) return;
      const line = p.lines[0];
      const qty = Math.max(1, Math.floor(line.qty / 10));
      const onHand = stock.get(line.productId) ?? 0;
      if (onHand < qty) return;
      stock.set(line.productId, onHand - qty);
      purchaseReturns.push({
        id: `pr-${purchaseReturns.length + 1}`,
        number: `PR-2026-${String(purchaseReturns.length + 1).padStart(4, "0")}`,
        date: day,
        purchaseId: p.id,
        supplierId: p.supplierId,
        lines: [{ productId: line.productId, qty, unitPrice: line.priceBasis === "KG" && line.weightKg ? round2((line.weightKg / line.qty) * line.unitPrice) : line.unitPrice }],
        reason: pick(["Thickness below specification", "Damaged in transit", "Wrong item supplied"]),
      });
    });
    if (dayOfWeek(day) === 0) continue; // Sunday closed (assumption for demo data)

    // Sales
    const invoicesToday = int(2, 6);
    for (let n = 0; n < invoicesToday; n++) {
      const walkIn = chance(0.35);
      const customer = walkIn ? CUSTOMERS[0] : pick(creditCustomers);
      const lineCount = walkIn ? int(1, 2) : int(1, 4);
      const lines: SalesInvoiceLine[] = [];
      const used = new Set<string>();
      for (let l = 0; l < lineCount; l++) {
        const p = pick(sellable);
        if (used.has(p.id)) continue;
        const qty = saleQty(p);
        if ((stock.get(p.id) ?? 0) < qty) continue;
        used.add(p.id);
        stock.set(p.id, (stock.get(p.id) ?? 0) - qty);
        const weight = p.tracksWeight && p.weightKgPerUnit ? round2(qty * p.weightKgPerUnit * (0.985 + rnd() * 0.03)) : null;
        const priceFactor = 1 - rnd() * 0.025;
        const unitPrice = p.priceBasis === "KG" ? Math.round(p.sellingPrice * priceFactor) : Math.round((p.sellingPrice * priceFactor) / 10) * 10;
        const gross = p.priceBasis === "KG" ? (weight ?? 0) * unitPrice : qty * unitPrice;
        lines.push({
          id: `inv-${salesInvoices.length + 1}-l${l}`,
          productId: p.id,
          description: p.name,
          qty,
          unit: p.stockUnit,
          weightKg: weight,
          priceBasis: p.priceBasis,
          unitPrice,
          discount: chance(0.15) ? Math.round(gross * 0.01 / 10) * 10 : 0,
          taxRate: 0,
          unitCost: p.avgCost,
        });
      }
      if (!lines.length) continue;
      const cancelled = !walkIn && chance(0.012);
      const inv: SalesInvoice = {
        id: `inv-${salesInvoices.length + 1}`,
        number: `SI-2026-${String(++invSeq).padStart(6, "0")}`,
        date: day,
        customerId: customer.id,
        customerName: customer.isWalkIn ? "Walk-in Customer" : customer.businessName,
        warehouseId: "wh-shop",
        salespersonId: pick(salesStaff).id,
        lines,
        invoiceDiscount: !walkIn && chance(0.1) ? int(1, 5) * 500 : 0,
        charges: chance(0.2) ? int(3, 15) * 100 : 0,
        notes: "",
        status: cancelled ? "CANCELLED" : "POSTED",
        kind: "GOODS",
        cancelReason: cancelled ? pick(["Wrong customer selected", "Duplicate invoice", "Customer changed order"]) : undefined,
      };
      salesInvoices.push(inv);
      if (cancelled) {
        for (const l of lines) stock.set(l.productId, (stock.get(l.productId) ?? 0) + l.qty);
        continue;
      }
      const total = invoiceTotals(inv).grandTotal;
      custBalance.set(customer.id, round2((custBalance.get(customer.id) ?? 0) + total));
      // Shops stop giving credit once a customer is past the limit: those sales are paid in full.
      const overLimit = !walkIn && customer.creditLimit > 0 && (custBalance.get(customer.id) ?? 0) > customer.creditLimit;
      const paidShare = walkIn || overLimit ? 1 : pick([0, 0, 0, 0.3, 0.5, 1, 1]);
      if (paidShare > 0) {
        const amount = paidShare === 1 ? total : Math.round((total * paidShare) / 1000) * 1000;
        if (amount > 0) {
          const m = walkIn ? { method: "CASH" as const, accountId: "acc-cash" } : methodFor(amount);
          addPayment({ date: day, direction: "RECEIPT", partyType: "CUSTOMER", partyId: customer.id, amount, ...m, reference: m.method === "CHEQUE" ? `Chq ${int(100000, 999999)}` : "", documentId: inv.id, notes: "Received at sale" });
          custBalance.set(customer.id, round2((custBalance.get(customer.id) ?? 0) - amount));
        }
      }

      // Occasional return a few days later
      if (chance(0.018)) {
        const retDate = addDays(day, int(1, 5));
        if (retDate < DEMO_TODAY) {
          const line = lines[0];
          const qty = Math.max(1, Math.floor(line.qty / 4));
          const unitPrice = line.priceBasis === "KG" && line.weightKg ? round2((line.weightKg / line.qty) * line.unitPrice) : line.unitPrice;
          salesReturns.push({
            id: `sr-${salesReturns.length + 1}`,
            number: `SR-2026-${String(++srSeq).padStart(4, "0")}`,
            date: retDate,
            invoiceId: inv.id,
            customerId: customer.id,
            lines: [{ productId: line.productId, qty, unitPrice, unitCost: line.unitCost }],
            reason: pick(["Wrong size supplied", "Excess quantity", "Surface damage on delivery"]),
            settlement: walkIn ? "CASH_REFUND" : "KHATA_CREDIT",
          });
          pendingIn.set(retDate, [...(pendingIn.get(retDate) ?? []), [line.productId, qty]]);
          const value = round2(qty * unitPrice);
          if (walkIn) {
            addPayment({ date: retDate, direction: "DISBURSEMENT", partyType: "CUSTOMER", partyId: customer.id, amount: value, method: "CASH", accountId: "acc-cash", reference: "Refund", documentId: inv.id, notes: "Cash refund against return" });
          } else {
            custBalance.set(customer.id, round2((custBalance.get(customer.id) ?? 0) - value));
          }
        }
      }
    }

    // Customer payments on account
    if (chance(0.7)) {
      const payers = creditCustomers.filter((c) => (custBalance.get(c.id) ?? 0) > 20_000);
      for (let k = 0; k < int(1, 2) && payers.length; k++) {
        const c = pick(payers);
        const bal = custBalance.get(c.id) ?? 0;
        const amount = Math.round((bal * (0.2 + rnd() * 0.5)) / 1000) * 1000;
        if (amount <= 0) continue;
        const m = methodFor(amount);
        addPayment({ date: day, direction: "RECEIPT", partyType: "CUSTOMER", partyId: c.id, amount, ...m, reference: m.method === "CHEQUE" ? `Chq ${int(100000, 999999)}` : m.method === "CASH" ? "" : `TID ${int(10000000, 99999999)}`, documentId: null, notes: "Payment on account" });
        custBalance.set(c.id, round2(bal - amount));
      }
    }

    // Purchases to restock
    const low = sellable.filter((p) => (stock.get(p.id) ?? 0) <= p.minStock && day < "2026-12-02");
    const bySupplier = new Map<string, Product[]>();
    for (const p of low) {
      if (!p.supplierId || !chance(0.4)) continue;
      const list = bySupplier.get(p.supplierId) ?? [];
      list.push(p);
      bySupplier.set(p.supplierId, list);
    }
    for (const [supplierId, list] of bySupplier) {
      const id = `pur-${purchases.length + 1}`;
      const purchase: PurchaseInvoice = {
        id,
        number: `PI-2026-${String(++piSeq).padStart(4, "0")}`,
        supplierBillNo: `${supplierId.toUpperCase().replace("-", "")}/${int(1000, 9999)}`,
        date: day,
        supplierId,
        warehouseId: "wh-shop",
        lines: list.map((p, i) => {
          const qty = p.stockUnit === "FT" ? p.minStock * 2 : p.minStock * 2 + int(0, p.minStock);
          const weight = p.tracksWeight && p.weightKgPerUnit ? round2(qty * p.weightKgPerUnit * (0.99 + rnd() * 0.02)) : null;
          stock.set(p.id, (stock.get(p.id) ?? 0) + qty);
          return { id: `${id}-l${i}`, productId: p.id, qty, weightKg: weight, priceBasis: p.priceBasis, unitPrice: Math.round(p.purchasePrice * (0.99 + rnd() * 0.03)), discount: 0 };
        }),
        freight: chance(0.6) ? int(3, 18) * 1000 : 0,
        notes: "",
        status: "POSTED",
      };
      purchases.push(purchase);
      const total = purchaseTotals(purchase).grandTotal;
      supBalance.set(supplierId, round2((supBalance.get(supplierId) ?? 0) + total));
      if (chance(0.3)) {
        const amount = Math.round((total * pick([0.5, 1])) / 1000) * 1000;
        const accountId = payFrom(amount > 100_000 ? "acc-bank-1" : "acc-cash", amount);
        if (accountId) {
          addPayment({ date: day, direction: "DISBURSEMENT", partyType: "SUPPLIER", partyId: supplierId, amount, method: disbursementMethod(accountId, "BANK_TRANSFER"), accountId, reference: "", documentId: id, notes: "Paid with bill" });
          supBalance.set(supplierId, round2((supBalance.get(supplierId) ?? 0) - amount));
        }
      }
    }

    // Weekly supplier payments (Saturdays)
    if (dayOfWeek(day) === 6) {
      for (const s of SUPPLIERS) {
        const bal = supBalance.get(s.id) ?? 0;
        if (bal < 50_000 || !chance(0.5)) continue;
        const amount = Math.round((bal * (0.3 + rnd() * 0.4)) / 1000) * 1000;
        const preferredMethod: PaymentMethod = amount > 150_000 ? pick(["BANK_TRANSFER", "CHEQUE"]) : "CASH";
        const accountId = payFrom(preferredMethod === "CASH" ? "acc-cash" : "acc-bank-1", amount);
        if (!accountId) continue;
        const method = disbursementMethod(accountId, preferredMethod);
        addPayment({ date: day, direction: "DISBURSEMENT", partyType: "SUPPLIER", partyId: s.id, amount, method, accountId, reference: method === "CHEQUE" ? `Chq ${int(100000, 999999)}` : "", documentId: null, notes: "Weekly payment" });
        supBalance.set(s.id, round2(bal - amount));
      }
    }

    // Cash management: deposit surplus counter cash in the bank; top up petty cash; keep banks funded
    const cashOnHand = cashFlow.get("acc-cash") ?? 0;
    if (cashOnHand > 350_000) {
      const amount = Math.floor((cashOnHand - 200_000) / 10_000) * 10_000;
      const to = chance(0.6) ? "acc-bank-1" : "acc-bank-2";
      transfers.push({ id: `trf-${transfers.length + 1}`, number: `TR-2026-${String(transfers.length + 1).padStart(4, "0")}`, date: day, fromAccountId: "acc-cash", toAccountId: to, amount, reference: `Deposit slip ${int(10000, 99999)}`, notes: "Cash deposited in bank" });
      cashFlow.set("acc-cash", cashOnHand - amount);
      cashFlow.set(to, (cashFlow.get(to) ?? 0) + amount);
    }
    if ((cashFlow.get("acc-petty") ?? 0) < 10_000) {
      transfers.push({ id: `trf-${transfers.length + 1}`, number: `TR-2026-${String(transfers.length + 1).padStart(4, "0")}`, date: day, fromAccountId: "acc-cash", toAccountId: "acc-petty", amount: 25_000, reference: "Petty cash top-up", notes: "" });
      cashFlow.set("acc-cash", (cashFlow.get("acc-cash") ?? 0) - 25_000);
      cashFlow.set("acc-petty", (cashFlow.get("acc-petty") ?? 0) + 25_000);
    }
    for (const [from, to] of [["acc-bank-1", "acc-bank-2"], ["acc-bank-2", "acc-bank-1"]] as const) {
      if ((cashFlow.get(to) ?? 0) < 300_000 && (cashFlow.get(from) ?? 0) > 1_000_000) {
        transfers.push({ id: `trf-${transfers.length + 1}`, number: `TR-2026-${String(transfers.length + 1).padStart(4, "0")}`, date: day, fromAccountId: from, toAccountId: to, amount: 500_000, reference: "Inter-bank transfer", notes: "" });
        cashFlow.set(from, (cashFlow.get(from) ?? 0) - 500_000);
        cashFlow.set(to, (cashFlow.get(to) ?? 0) + 500_000);
      }
    }

    // Expenses
    const addExpense = (categoryId: string, amount: number, description: string, preferred = "acc-cash", machineId: string | null = null) => {
      // Petty cash is topped up daily, so small petty expenses always fit; others need funds.
      const accountId = preferred === "acc-petty" && (cashFlow.get("acc-petty") ?? 0) >= amount ? preferred : payFrom(preferred === "acc-petty" ? "acc-cash" : preferred, amount);
      if (!accountId) return;
      expenses.push({
        id: `exp-${expenses.length + 1}`,
        number: `EX-2026-${String(++exSeq).padStart(4, "0")}`,
        date: day,
        categoryId,
        amount,
        method: accountId === "acc-cash" || accountId === "acc-petty" ? "CASH" : "BANK_TRANSFER",
        accountId,
        description,
        machineId,
        recordedBy: pick(["emp-2", "emp-3"]),
        hasReceipt: chance(0.7),
      });
      cashFlow.set(accountId, (cashFlow.get(accountId) ?? 0) - amount);
    };
    const dom = Number(day.slice(8));
    if (dom === 1 || (dom === 2 && dayOfWeek(addDays(day, -1)) === 0)) {
      addExpense("exc-rent", 85_000, "Monthly rent — shop and godown", "acc-bank-1");
      const payroll = EMPLOYEES.reduce((a, e) => a + e.monthlySalary, 0);
      addExpense("exc-salaries", payroll, "Staff salaries for previous month", "acc-bank-1");
    }
    if (dom === 10) addExpense("exc-electricity", int(62, 98) * 1000, "Electricity bill (shop + machines)", "acc-bank-2");
    if (dom === 5) addExpense("exc-telephone", 6_500, "Mobile packages and internet", "acc-petty");
    if (dom === 28) addExpense("exc-bank", int(8, 25) * 100, "Bank charges", "acc-bank-1");
    if (chance(0.3)) addExpense("exc-fuel", int(3, 9) * 1000, "Fuel for delivery vehicle", "acc-petty");
    if (chance(0.25)) addExpense("exc-transport", int(2, 12) * 1000, "Loading / delivery charges paid", "acc-cash");
    if (chance(0.05)) addExpense("exc-repairs", int(3, 20) * 1000, pick(["Shutter repair", "Weighing scale service", "Shop wiring repair"]), "acc-cash");
    if (chance(0.06)) {
      const m = pick(MACHINES);
      addExpense("exc-maintenance", int(4, 30) * 1000, `${m.code} — ${pick(["hydraulic oil top-up", "seal replacement", "electrical repair", "die sharpening"])}`, "acc-cash", m.id);
    }
    if (chance(0.08)) addExpense("exc-misc", int(5, 30) * 100, pick(["Tea and refreshments", "Stationery", "Cleaning supplies"]), "acc-petty");

    // Machine jobs
    const jobsToday = int(1, 3);
    for (let j = 0; j < jobsToday; j++) {
      const machine = pick(MACHINES);
      if (machine.status === "UNDER_MAINTENANCE" && day > "2026-12-01") continue;
      const customer = pick(machineClients);
      const age = (Date.UTC(2026, 11, 7) - Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)))) / 86_400_000;
      let hours = 0;
      let quantity = 0;
      if (machine.defaultPricingModel === "PER_HOUR") {
        hours = int(2, 8);
        quantity = hours;
      } else if (machine.defaultPricingModel === "PER_PIECE") {
        quantity = int(2, 20) * 10;
        hours = Math.max(1, Math.round(quantity / 40));
      } else {
        quantity = int(1, 2);
        hours = quantity * 8;
      }
      const completedDate = addDays(day, machine.defaultPricingModel === "PER_DAY" ? quantity - 1 : int(0, 1));
      let status: MachineJob["status"];
      if (age > 4) status = chance(0.04) ? "CANCELLED" : chance(0.88) ? "INVOICED" : "COMPLETED";
      else status = pick(["NEW", "IN_PROGRESS", "IN_PROGRESS", "COMPLETED"]);
      const job: MachineJob = {
        id: `job-${machineJobs.length + 1}`,
        number: `MJ-2026-${String(++jobSeq).padStart(4, "0")}`,
        machineId: machine.id,
        customerId: customer.id,
        description: pick(machine.id === "mch-1" ? ["Chassis long member forming", "Cross member pressing", "Bracket forming"] : machine.id === "mch-2" ? ["Sheet bending — trailer side panels", "Channel bending for body frame", "Door panel bending"] : ["Punching mounting holes", "Washer blanking", "Bracket punching"]),
        materialOwner: chance(0.85) ? "CUSTOMER" : "ITTEHAD",
        materialDetails: pick(["MS 5 mm plates", "GP 20g sheets", "MS 3 mm strips", "Channel 4×2", "MS 8 mm plates"]),
        pricingModel: machine.defaultPricingModel,
        rate: machine.defaultRate,
        quantity,
        hours: status === "NEW" ? 0 : hours,
        startDate: day,
        completedDate: status === "COMPLETED" || status === "INVOICED" ? (completedDate > DEMO_TODAY ? DEMO_TODAY : completedDate) : null,
        status,
        operatorId: pick(["emp-7", "emp-8"]),
        invoiceId: null,
      };
      if (status === "INVOICED") {
        const amount = jobCharge(job);
        const svc = SERVICE_PRODUCTS.find((s) => s.machineId === machine.id)!;
        const invDate = job.completedDate ?? day;
        const inv: SalesInvoice = {
          id: `inv-${salesInvoices.length + 1}`,
          number: `SI-2026-${String(++invSeq).padStart(6, "0")}`,
          date: invDate,
          customerId: customer.id,
          customerName: customer.businessName,
          warehouseId: "wh-shop",
          salespersonId: "emp-2",
          lines: [{ id: `inv-${salesInvoices.length + 1}-l0`, productId: svc.id, description: `${machine.code}: ${job.description} (${job.number})`, qty: 1, unit: "PCS", weightKg: null, priceBasis: "UNIT", unitPrice: amount, discount: 0, taxRate: 0, unitCost: 0 }],
          invoiceDiscount: 0,
          charges: 0,
          notes: `Machine job ${job.number}`,
          status: "POSTED",
          kind: "MACHINE_SERVICE",
        };
        salesInvoices.push(inv);
        job.invoiceId = inv.id;
        custBalance.set(customer.id, round2((custBalance.get(customer.id) ?? 0) + amount));
        if (chance(0.6)) {
          addPayment({ date: invDate, direction: "RECEIPT", partyType: "CUSTOMER", partyId: customer.id, amount, method: "CASH", accountId: "acc-cash", reference: "", documentId: inv.id, notes: "Machine job paid on completion" });
          custBalance.set(customer.id, round2((custBalance.get(customer.id) ?? 0) - amount));
        }
      }
      machineJobs.push(job);
    }
  }

  // Sort invoices by date so numbering looks chronological (service invoices can be dated later)
  salesInvoices.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  salesInvoices.forEach((inv, i) => {
    inv.number = `SI-2026-${String(i + 1).padStart(6, "0")}`;
  });

  // ---------- Stock adjustments (built inside the daily loop) ----------
  adjSeed.forEach(([date, reason, productId, qty, notes, status]) => {
    if (status === "POSTED" && !adjApplied.has(`${date}|${productId}`)) return;
    const p = productById.get(productId);
    adjustments.push({
      id: `adj-${adjustments.length + 1}`,
      number: `ADJ-2026-${String(adjustments.length + 1).padStart(3, "0")}`,
      date,
      warehouseId: "wh-shop",
      reason,
      lines: [{ productId, qty, weightKg: p?.tracksWeight && p.weightKgPerUnit ? round2(qty * p.weightKgPerUnit) : null }],
      notes,
      status,
      requestedBy: pick(["emp-6", "emp-2"]),
    });
  });

  // ---------- Purchase orders ----------
  const purchaseOrders: PurchaseOrder[] = [
    ["2026-10-02", "2026-10-09", "sup-1", "RECEIVED"],
    ["2026-10-20", "2026-10-28", "sup-3", "RECEIVED"],
    ["2026-11-05", "2026-11-12", "sup-4", "CLOSED"],
    ["2026-11-21", "2026-11-30", "sup-8", "PARTIALLY_RECEIVED"],
    ["2026-12-01", "2026-12-10", "sup-1", "SENT"],
    ["2026-12-03", "2026-12-12", "sup-6", "SENT"],
    ["2026-12-06", "2026-12-15", "sup-3", "DRAFT"],
  ].map(([date, expectedDate, supplierId, status], i) => {
    const items = products.filter((p) => p.supplierId === supplierId).slice(0, 3);
    return {
      id: `po-${i + 1}`,
      number: `PO-2026-${String(i + 1).padStart(4, "0")}`,
      date,
      expectedDate,
      supplierId,
      lines: items.map((p) => ({ productId: p.id, qty: p.stockUnit === "FT" ? 400 : p.minStock * 2, unitPrice: p.purchasePrice })),
      status: status as PurchaseOrder["status"],
      notes: status === "DRAFT" ? "Awaiting rate confirmation" : "",
    };
  });

  // ---------- Maintenance ----------
  const maintenance: MachineMaintenance[] = [
    ["mch-1", "2026-06-20", "PREVENTIVE", "Hydraulic oil change and filter replacement", 4, 18_500, 3_000, "COMPLETED"],
    ["mch-2", "2026-07-11", "BREAKDOWN", "Back-gauge motor rewinding", 16, 24_000, 6_000, "COMPLETED"],
    ["mch-3", "2026-08-03", "PREVENTIVE", "Flywheel bearing greasing, belt tension", 3, 4_500, 2_000, "COMPLETED"],
    ["mch-1", "2026-09-15", "BREAKDOWN", "Main cylinder seal leakage", 20, 46_000, 9_000, "COMPLETED"],
    ["mch-2", "2026-10-09", "PREVENTIVE", "Top tool and die alignment", 5, 6_000, 3_000, "COMPLETED"],
    ["mch-3", "2026-11-28", "BREAKDOWN", "Clutch and brake overhaul", 48, 78_000, 15_000, "COMPLETED"],
    ["mch-1", "2026-12-14", "PREVENTIVE", "Quarterly hydraulic service", 4, 0, 0, "SCHEDULED"],
    ["mch-3", "2026-12-09", "BREAKDOWN", "Clutch overhaul — re-test and commissioning", 8, 0, 5_000, "SCHEDULED"],
  ].map(([machineId, date, kind, description, downtimeHours, partsCost, labourCost, status], i) => ({
    id: `mt-${i + 1}`,
    number: `MT-2026-${String(i + 1).padStart(3, "0")}`,
    machineId: machineId as string,
    date: date as string,
    kind: kind as MachineMaintenance["kind"],
    description: description as string,
    downtimeHours: downtimeHours as number,
    partsCost: partsCost as number,
    labourCost: labourCost as number,
    performedBy: i % 2 === 0 ? "Ghulam Mustafa (in-house)" : "Outside mechanic (demo)",
    status: status as MachineMaintenance["status"],
  }));

  return {
    settings: DEFAULT_SETTINGS,
    units: UNITS,
    categories: CATEGORIES,
    warehouses: WAREHOUSES,
    products: [...products, ...SERVICE_PRODUCTS],
    openingStock,
    customers: CUSTOMERS,
    suppliers: SUPPLIERS,
    salesInvoices,
    salesReturns,
    purchases,
    purchaseOrders,
    purchaseReturns,
    payments,
    moneyAccounts: MONEY_ACCOUNTS,
    transfers,
    expenseCategories: EXPENSE_CATEGORIES,
    expenses,
    adjustments,
    machines: MACHINES,
    machineJobs,
    maintenance,
    employees: EMPLOYEES,
    roles: ROLES,
    ledgerAccounts: LEDGER_ACCOUNTS,
  };
}
