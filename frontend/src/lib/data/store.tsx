"use client";

/**
 * Centralized mock data service.
 *
 * Every page reads data and performs actions ONLY through `useData()`. Pages never
 * import mock files directly. When the backend is ready, this provider is replaced by
 * API calls (TanStack Query) with the same shapes, and the derived calculations
 * (stock, khata, journal) move to the server, which is their real owner.
 *
 * Data lives in browser memory: changes survive navigation but reset on reload.
 * Nothing here is a real business transaction.
 */
import { createContext, useContext, useMemo, useReducer, type ReactNode } from "react";
import type {
  AccountTransfer,
  BusinessSettings,
  Category,
  Customer,
  Employee,
  Expense,
  ExpenseCategory,
  Machine,
  MachineJob,
  MachineMaintenance,
  Payment,
  Product,
  PurchaseInvoice,
  PurchaseOrder,
  PurchaseReturn,
  Role,
  SalesInvoice,
  SalesReturn,
  StockAdjustment,
  Supplier,
  Warehouse,
} from "@/types/domain";
import { generateSeedState } from "@/lib/mock/generate";
import { DEMO_TODAY } from "@/lib/domain/dates";
import { jobCharge } from "@/lib/domain/machines";
import { deriveJournal } from "@/lib/domain/journal";
import { payables, receivables } from "@/lib/domain/ledger";
import { deriveMovements, movingAverageCost, stockByProduct, stockByProductWarehouse } from "@/lib/domain/stock";
import { landedUnitCost } from "@/lib/domain/invoice";
import type { DataState } from "./state";

type CollectionKey = { [K in keyof DataState]: DataState[K] extends Array<{ id: string }> ? K : never }[keyof DataState];
type ItemOf<K extends CollectionKey> = DataState[K] extends Array<infer T> ? T : never;

type Action =
  | { type: "insert"; collection: CollectionKey; item: { id: string } }
  | { type: "update"; collection: CollectionKey; id: string; patch: Record<string, unknown> }
  | { type: "settings"; patch: Partial<BusinessSettings> }
  | { type: "batch"; actions: Action[] };

function reducer(state: DataState, action: Action): DataState {
  switch (action.type) {
    case "insert": {
      const list = state[action.collection] as Array<{ id: string }>;
      return { ...state, [action.collection]: [...list, action.item] };
    }
    case "update": {
      const list = state[action.collection] as Array<{ id: string }>;
      return { ...state, [action.collection]: list.map((x) => (x.id === action.id ? { ...x, ...action.patch } : x)) };
    }
    case "settings":
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case "batch":
      return action.actions.reduce(reducer, state);
  }
}

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/** Next sequential document number for a series, e.g. SI-2026-000612. */
function nextNumber(existing: ReadonlyArray<{ number: string }>, prefix: string, pad: number): string {
  const year = DEMO_TODAY.slice(0, 4);
  const head = `${prefix}-${year}-`;
  let max = 0;
  for (const e of existing) {
    if (e.number.startsWith(head)) max = Math.max(max, Number(e.number.slice(head.length)) || 0);
  }
  return `${head}${String(max + 1).padStart(pad, "0")}`;
}

function nextCode(existing: ReadonlyArray<{ code: string }>, prefix: string, pad: number): string {
  let max = 0;
  for (const e of existing) {
    if (e.code.startsWith(prefix)) max = Math.max(max, Number(e.code.slice(prefix.length)) || 0);
  }
  return `${prefix}${String(max + 1).padStart(pad, "0")}`;
}

export interface PaymentInput {
  amount: number;
  method: Payment["method"];
  accountId: string;
  reference: string;
}

function makeActions(state: DataState, dispatch: (a: Action) => void) {
  const insert = <K extends CollectionKey>(collection: K, item: ItemOf<K>) =>
    dispatch({ type: "insert", collection, item: item as { id: string } });
  const update = <K extends CollectionKey>(collection: K, id: string, patch: Partial<ItemOf<K>>) =>
    dispatch({ type: "update", collection, id, patch: patch as Record<string, unknown> });

  const paymentFor = (
    p: PaymentInput & { date: string; direction: Payment["direction"]; partyType: Payment["partyType"]; partyId: string; documentId: string | null; notes: string },
    extra: Payment[] = [],
  ): Payment => {
    const prefix = p.direction === "RECEIPT" ? "RV" : "PV";
    return {
      id: newId("pay"),
      number: nextNumber([...state.payments, ...extra], prefix, 5),
      date: p.date,
      direction: p.direction,
      partyType: p.partyType,
      partyId: p.partyId,
      amount: p.amount,
      method: p.method,
      accountId: p.accountId,
      reference: p.reference,
      documentId: p.documentId,
      notes: p.notes,
      createdInSession: true,
    };
  };

  return {
    addProduct(input: Omit<Product, "id">) {
      const id = newId("prd");
      insert("products", { ...input, id });
      return id;
    },
    updateProduct(id: string, patch: Partial<Product>) {
      update("products", id, patch);
    },
    addCategory(input: Omit<Category, "id">) {
      const id = newId("cat");
      insert("categories", { ...input, id });
      return id;
    },
    addWarehouse(input: Omit<Warehouse, "id">) {
      const id = newId("wh");
      insert("warehouses", { ...input, id });
      return id;
    },
    addCustomer(input: Omit<Customer, "id" | "code">) {
      const id = newId("cus");
      insert("customers", { ...input, id, code: nextCode(state.customers, "CUS-", 4) });
      return id;
    },
    updateCustomer(id: string, patch: Partial<Customer>) {
      update("customers", id, patch);
    },
    addSupplier(input: Omit<Supplier, "id" | "code">) {
      const id = newId("sup");
      insert("suppliers", { ...input, id, code: nextCode(state.suppliers, "SUP-", 4) });
      return id;
    },
    updateSupplier(id: string, patch: Partial<Supplier>) {
      update("suppliers", id, patch);
    },
    /** Posts a sales invoice (and the payment taken at the counter) in one step. */
    createSalesInvoice(input: Omit<SalesInvoice, "id" | "number" | "status">, payment?: PaymentInput) {
      const id = newId("inv");
      const invoice: SalesInvoice = { ...input, id, number: nextNumber(state.salesInvoices, "SI", 6), status: "POSTED", createdInSession: true };
      const actions: Action[] = [{ type: "insert", collection: "salesInvoices", item: invoice }];
      if (payment && payment.amount > 0) {
        actions.push({
          type: "insert",
          collection: "payments",
          item: paymentFor({ ...payment, date: input.date, direction: "RECEIPT", partyType: "CUSTOMER", partyId: input.customerId, documentId: id, notes: "Received at sale" }),
        });
      }
      dispatch({ type: "batch", actions });
      return id;
    },
    cancelSalesInvoice(id: string, reason: string) {
      update("salesInvoices", id, { status: "CANCELLED", cancelReason: reason });
    },
    createSalesReturn(input: Omit<SalesReturn, "id" | "number">) {
      const id = newId("sr");
      const ret: SalesReturn = { ...input, id, number: nextNumber(state.salesReturns, "SR", 4), createdInSession: true };
      const actions: Action[] = [{ type: "insert", collection: "salesReturns", item: ret }];
      if (input.settlement === "CASH_REFUND") {
        const value = input.lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
        actions.push({
          type: "insert",
          collection: "payments",
          item: paymentFor({ amount: Math.round(value * 100) / 100, method: "CASH", accountId: "acc-cash", reference: "Refund", date: input.date, direction: "DISBURSEMENT", partyType: "CUSTOMER", partyId: input.customerId, documentId: input.invoiceId, notes: `Cash refund for ${ret.number}` }),
        });
      }
      dispatch({ type: "batch", actions });
      return id;
    },
    recordPayment(input: Omit<Payment, "id" | "number" | "createdInSession">) {
      const p = paymentFor(input);
      insert("payments", p);
      return p.id;
    },
    createPurchase(input: Omit<PurchaseInvoice, "id" | "number" | "status">, payment?: PaymentInput) {
      const id = newId("pur");
      const purchase: PurchaseInvoice = { ...input, id, number: nextNumber(state.purchases, "PI", 4), status: "POSTED", createdInSession: true };
      const actions: Action[] = [{ type: "insert", collection: "purchases", item: purchase }];
      // Moving-average cost and last purchase price update with each receipt.
      const onHand = stockByProduct(deriveMovements(state));
      for (const line of input.lines) {
        const product = state.products.find((p) => p.id === line.productId);
        if (!product || product.kind !== "STOCK") continue;
        const oldQty = Math.max(onHand.get(product.id)?.qty ?? 0, 0);
        actions.push({
          type: "update",
          collection: "products",
          id: product.id,
          patch: { avgCost: movingAverageCost(oldQty, product.avgCost, line.qty, landedUnitCost(purchase, line)), purchasePrice: line.unitPrice },
        });
      }
      if (payment && payment.amount > 0) {
        actions.push({
          type: "insert",
          collection: "payments",
          item: paymentFor({ ...payment, date: input.date, direction: "DISBURSEMENT", partyType: "SUPPLIER", partyId: input.supplierId, documentId: id, notes: "Paid with bill" }),
        });
      }
      dispatch({ type: "batch", actions });
      return id;
    },
    /** Cancelling a bill reverses its stock, payable and journal; the record stays for audit. */
    cancelPurchase(id: string, reason: string) {
      update("purchases", id, { status: "CANCELLED", cancelReason: reason });
    },
    createPurchaseReturn(input: Omit<PurchaseReturn, "id" | "number">) {
      const id = newId("pr");
      insert("purchaseReturns", { ...input, id, number: nextNumber(state.purchaseReturns, "PR", 4), createdInSession: true });
      return id;
    },
    createPurchaseOrder(input: Omit<PurchaseOrder, "id" | "number">) {
      const id = newId("po");
      insert("purchaseOrders", { ...input, id, number: nextNumber(state.purchaseOrders, "PO", 4) });
      return id;
    },
    updatePurchaseOrder(id: string, patch: Partial<PurchaseOrder>) {
      update("purchaseOrders", id, patch);
    },
    addTransfer(input: Omit<AccountTransfer, "id" | "number">) {
      const id = newId("trf");
      insert("transfers", { ...input, id, number: nextNumber(state.transfers, "TR", 4), createdInSession: true });
      return id;
    },
    addExpense(input: Omit<Expense, "id" | "number">) {
      const id = newId("exp");
      insert("expenses", { ...input, id, number: nextNumber(state.expenses, "EX", 4), createdInSession: true });
      return id;
    },
    addExpenseCategory(input: Omit<ExpenseCategory, "id">) {
      const id = newId("exc");
      insert("expenseCategories", { ...input, id });
      return id;
    },
    addAdjustment(input: Omit<StockAdjustment, "id" | "number">) {
      const id = newId("adj");
      insert("adjustments", { ...input, id, number: nextNumber(state.adjustments, "ADJ", 3), createdInSession: true });
      return id;
    },
    decideAdjustment(id: string, approve: boolean) {
      update("adjustments", id, { status: approve ? "POSTED" : "REJECTED" });
    },
    addMachineJob(input: Omit<MachineJob, "id" | "number">) {
      const id = newId("job");
      insert("machineJobs", { ...input, id, number: nextNumber(state.machineJobs, "MJ", 4), createdInSession: true });
      return id;
    },
    updateMachineJob(id: string, patch: Partial<MachineJob>) {
      update("machineJobs", id, patch);
    },
    /** Creates the service invoice for a completed job and links it. */
    invoiceMachineJob(jobId: string, date: string) {
      const job = state.machineJobs.find((j) => j.id === jobId);
      if (!job) return null;
      const machine = state.machines.find((m) => m.id === job.machineId);
      const service = state.products.find((p) => p.kind === "SERVICE" && p.machineId === job.machineId);
      const customer = state.customers.find((c) => c.id === job.customerId);
      if (!service || !customer) return null;
      const id = newId("inv");
      const invoice: SalesInvoice = {
        id,
        number: nextNumber(state.salesInvoices, "SI", 6),
        date,
        customerId: customer.id,
        customerName: customer.isWalkIn ? "Walk-in Customer" : customer.businessName,
        warehouseId: "wh-shop",
        salespersonId: "emp-2",
        lines: [{ id: `${id}-l0`, productId: service.id, description: `${machine?.code ?? "Press"}: ${job.description} (${job.number})`, qty: 1, unit: "PCS", weightKg: null, priceBasis: "UNIT", unitPrice: jobCharge(job), discount: 0, taxRate: 0, unitCost: 0 }],
        invoiceDiscount: 0,
        charges: 0,
        notes: `Machine job ${job.number}`,
        status: "POSTED",
        kind: "MACHINE_SERVICE",
        createdInSession: true,
      };
      dispatch({
        type: "batch",
        actions: [
          { type: "insert", collection: "salesInvoices", item: invoice },
          { type: "update", collection: "machineJobs", id: jobId, patch: { status: "INVOICED", invoiceId: id } },
        ],
      });
      return id;
    },
    updateMachine(id: string, patch: Partial<Machine>) {
      update("machines", id, patch);
    },
    addMaintenance(input: Omit<MachineMaintenance, "id" | "number">) {
      const id = newId("mt");
      insert("maintenance", { ...input, id, number: nextNumber(state.maintenance, "MT", 3), createdInSession: true });
      return id;
    },
    updateMaintenance(id: string, patch: Partial<MachineMaintenance>) {
      update("maintenance", id, patch);
    },
    addEmployee(input: Omit<Employee, "id" | "code">) {
      const id = newId("emp");
      insert("employees", { ...input, id, code: nextCode(state.employees, "EMP-", 3), createdInSession: true });
      return id;
    },
    updateEmployee(id: string, patch: Partial<Employee>) {
      update("employees", id, patch);
    },
    addRole(input: Omit<Role, "id">) {
      const id = newId("role");
      insert("roles", { ...input, id, createdInSession: true });
      return id;
    },
    updateRole(id: string, patch: Partial<Role>) {
      update("roles", id, patch);
    },
    updateSettings(patch: Partial<BusinessSettings>) {
      dispatch({ type: "settings", patch });
    },
  };
}

export type DataActions = ReturnType<typeof makeActions>;

function deriveAll(state: DataState) {
  const movements = deriveMovements(state);
  return {
    movements,
    stock: stockByProduct(movements),
    stockByWarehouse: stockByProductWarehouse(movements),
    receivables: receivables(state),
    payables: payables(state),
    journal: deriveJournal(state),
    productById: new Map(state.products.map((x) => [x.id, x])),
    customerById: new Map(state.customers.map((x) => [x.id, x])),
    supplierById: new Map(state.suppliers.map((x) => [x.id, x])),
    categoryById: new Map(state.categories.map((x) => [x.id, x])),
    machineById: new Map(state.machines.map((x) => [x.id, x])),
    employeeById: new Map(state.employees.map((x) => [x.id, x])),
    accountById: new Map(state.moneyAccounts.map((x) => [x.id, x])),
    warehouseById: new Map(state.warehouses.map((x) => [x.id, x])),
    expenseCategoryById: new Map(state.expenseCategories.map((x) => [x.id, x])),
    roleById: new Map(state.roles.map((x) => [x.id, x])),
  };
}

export type Derived = ReturnType<typeof deriveAll>;

interface DataContextValue {
  state: DataState;
  derived: Derived;
  actions: DataActions;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, generateSeedState);
  const derived = useMemo(() => deriveAll(state), [state]);
  const actions = useMemo(() => makeActions(state, dispatch), [state]);
  const value = useMemo(() => ({ state, derived, actions }), [state, derived, actions]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("useData must be used inside <DataProvider>");
  return ctx;
}
