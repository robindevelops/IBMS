import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, numeric, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./platform.js";

/**
 * Business tables (database design §3.2, §3.5, §3.7, §3.8).
 * Money is NUMERIC(18,2), quantities NUMERIC(18,4), rates NUMERIC(18,6).
 * Paid / outstanding amounts are never stored on a bill: they come from payment_allocations.
 * Customer balances are never stored: they come from journal_lines on the receivable account.
 */

const money = (name: string) => numeric(name, { precision: 18, scale: 2 });
const createdCols = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
};

// ── Parties ────────────────────────────────────────────────────────────────

export const parties = pgTable(
  "parties",
  {
    id: uuid("id").primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    businessName: text("business_name"),
    cnic: text("cnic"),
    ntn: text("ntn"),
    address: text("address"),
    city: text("city"),
    partyType: text("party_type").notNull().default("RETAIL"),
    isWalkIn: boolean("is_walk_in").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    notes: text("notes"),
    version: integer("version").notNull().default(1),
    ...createdCols,
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => [
    check("parties_party_type_chk", sql`${t.partyType} in ('RETAIL','WHOLESALE','TRAILER_MAKER','WORKSHOP','CONTRACTOR','MACHINE_CLIENT','OTHER')`),
    uniqueIndex("parties_one_walk_in").on(t.isWalkIn).where(sql`${t.isWalkIn}`),
  ],
);

export const partyContacts = pgTable(
  "party_contacts",
  {
    id: uuid("id").primaryKey(),
    partyId: uuid("party_id").notNull().references(() => parties.id, { onDelete: "restrict" }),
    phone: text("phone").notNull(),
    label: text("label"),
    isWhatsapp: boolean("is_whatsapp").notNull().default(false),
  },
  (t) => [index("party_contacts_phone").on(t.phone)],
);

export const customerProfiles = pgTable("customer_profiles", {
  partyId: uuid("party_id").primaryKey().references(() => parties.id, { onDelete: "restrict" }),
  creditLimit: money("credit_limit").notNull().default("0"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(0),
});

// ── General ledger ─────────────────────────────────────────────────────────

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    type: text("type").notNull(),
    parentId: uuid("parent_id"),
    isPostable: boolean("is_postable").notNull().default(true),
    requiresParty: boolean("requires_party").notNull().default(false),
    /** CASH, BANK or WALLET for money accounts that payments can land in; null otherwise */
    moneyKind: text("money_kind"),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [
    check("accounts_type_chk", sql`${t.type} in ('ASSET','LIABILITY','EQUITY','INCOME','EXPENSE')`),
    check("accounts_money_kind_chk", sql`${t.moneyKind} is null or ${t.moneyKind} in ('CASH','BANK','WALLET')`),
  ],
);

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: uuid("id").primaryKey(),
    number: text("number").notNull().unique(),
    entryDate: date("entry_date").notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    purpose: text("purpose").notNull().default("MAIN"),
    reversesEntryId: uuid("reverses_entry_id").unique(),
    memo: text("memo"),
    postedBy: uuid("posted_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // D9: a document can't be posted to the ledger twice
    unique("journal_entries_source_once").on(t.sourceType, t.sourceId, t.purpose),
    index("journal_entries_date").on(t.entryDate),
  ],
);

export const journalLines = pgTable(
  "journal_lines",
  {
    id: uuid("id").primaryKey(),
    entryId: uuid("entry_id").notNull().references(() => journalEntries.id, { onDelete: "restrict" }),
    lineNo: integer("line_no").notNull(),
    accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "restrict" }),
    debit: money("debit").notNull().default("0"),
    credit: money("credit").notNull().default("0"),
    partyId: uuid("party_id").references(() => parties.id, { onDelete: "restrict" }),
    lineMemo: text("line_memo"),
  },
  (t) => [
    // D2: a line is either a debit or a credit, never both or negative
    check("journal_lines_one_side_chk", sql`${t.debit} >= 0 and ${t.credit} >= 0 and ((${t.debit} = 0) <> (${t.credit} = 0))`),
    index("journal_lines_party").on(t.partyId, t.accountId, t.entryId),
    index("journal_lines_account").on(t.accountId, t.entryId),
  ],
);

// ── Sales: bills ───────────────────────────────────────────────────────────

export const salesInvoices = pgTable(
  "sales_invoices",
  {
    id: uuid("id").primaryKey(),
    number: text("number").notNull().unique(),
    /** BILL_BOOK: a daily bill recorded from the shop's bill book (no stock). POS: future product-based sale. */
    kind: text("kind").notNull().default("BILL_BOOK"),
    /** The number printed on the physical bill-book page, when there is one */
    bookRef: text("book_ref"),
    status: text("status").notNull(),
    invoiceDate: date("invoice_date").notNull(),
    customerId: uuid("customer_id").notNull().references(() => parties.id, { onDelete: "restrict" }),
    customerNameSnapshot: text("customer_name_snapshot").notNull(),
    customerPhoneSnapshot: text("customer_phone_snapshot"),
    subtotal: money("subtotal").notNull(),
    discountTotal: money("discount_total").notNull().default("0"),
    chargesTotal: money("charges_total").notNull().default("0"),
    grandTotal: money("grand_total").notNull(),
    notes: text("notes"),
    idempotencyKey: uuid("idempotency_key").notNull().unique(),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    postedBy: uuid("posted_by").references(() => users.id, { onDelete: "restrict" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by").references(() => users.id, { onDelete: "restrict" }),
    cancelReason: text("cancel_reason"),
    /** 1 when first saved; goes up by one with each edit (history in sales_invoice_revisions) */
    revision: integer("revision").notNull().default(1),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    editedBy: uuid("edited_by").references(() => users.id, { onDelete: "restrict" }),
    ...createdCols,
  },
  (t) => [
    check("sales_invoices_status_chk", sql`${t.status} in ('DRAFT','POSTED','CANCELLED')`),
    check("sales_invoices_kind_chk", sql`${t.kind} in ('BILL_BOOK','POS')`),
    // D14: amounts sensible
    check("sales_invoices_amounts_chk", sql`${t.subtotal} >= 0 and ${t.discountTotal} >= 0 and ${t.chargesTotal} >= 0 and ${t.grandTotal} >= 0`),
    check("sales_invoices_total_chk", sql`${t.grandTotal} = ${t.subtotal} - ${t.discountTotal} + ${t.chargesTotal}`),
    check("sales_invoices_cancel_chk", sql`(${t.status} = 'CANCELLED') = (${t.cancelledAt} is not null)`),
    // The same physical bill can't be entered twice (cancelled entries free the number for a corrected re-entry)
    uniqueIndex("sales_invoices_book_ref_once").on(t.kind, sql`lower(${t.bookRef})`).where(sql`${t.bookRef} is not null and ${t.status} <> 'CANCELLED'`),
    index("sales_invoices_customer_date").on(t.customerId, t.invoiceDate),
    index("sales_invoices_date").on(t.invoiceDate),
  ],
);

export const salesInvoiceLines = pgTable(
  "sales_invoice_lines",
  {
    id: uuid("id").primaryKey(),
    invoiceId: uuid("invoice_id").notNull().references(() => salesInvoices.id, { onDelete: "restrict" }),
    lineNo: integer("line_no").notNull(),
    /** Null for bill-book lines, which are free text */
    productId: uuid("product_id"),
    description: text("description").notNull(),
    /** Quantity and rate are optional: some bill-book lines are a lump sum */
    qty: numeric("qty", { precision: 18, scale: 4 }),
    unit: text("unit"),
    rate: numeric("rate", { precision: 18, scale: 6 }),
    lineTotal: money("line_total").notNull(),
    /** Which version of the bill this line belongs to. Lines of earlier versions are kept, never changed. */
    revision: integer("revision").notNull().default(1),
  },
  (t) => [
    unique("sales_invoice_lines_no").on(t.invoiceId, t.revision, t.lineNo),
    check("sales_invoice_lines_amounts_chk", sql`${t.lineTotal} >= 0 and (${t.qty} is null or ${t.qty} > 0) and (${t.rate} is null or ${t.rate} >= 0)`),
    check("sales_invoice_lines_desc_chk", sql`length(trim(${t.description})) > 0`),
  ],
);

/** One row per edit of a bill: what it was before, what it became, who changed it and why. Append-only. */
export const salesInvoiceRevisions = pgTable(
  "sales_invoice_revisions",
  {
    id: uuid("id").primaryKey(),
    invoiceId: uuid("invoice_id").notNull().references(() => salesInvoices.id, { onDelete: "restrict" }),
    /** The revision number the bill moved to with this edit (2 for the first edit) */
    revision: integer("revision").notNull(),
    reason: text("reason").notNull(),
    before: jsonb("before").notNull(),
    after: jsonb("after").notNull(),
    editedAt: timestamp("edited_at", { withTimezone: true }).notNull().defaultNow(),
    editedBy: uuid("edited_by").notNull().references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => [
    unique("sales_invoice_revisions_once").on(t.invoiceId, t.revision),
    check("sales_invoice_revisions_reason_chk", sql`length(trim(${t.reason})) > 0`),
    check("sales_invoice_revisions_no_chk", sql`${t.revision} >= 2`),
  ],
);

// ── Products (the items the shop sells) ──────────────────────────────────

/**
 * The shop's item list, picked from when writing a bill. Only names, sizes and the
 * current selling rate; stock is not tracked here. A bill line keeps its own copy of
 * the description and rate, so changing a rate never changes an old bill.
 */
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    nameUr: text("name_ur"),
    size: text("size"),
    unit: text("unit").notNull().default("kg"),
    /** Current rate per unit. Null until the owner sets it. */
    rate: numeric("rate", { precision: 18, scale: 6 }),
    rateUpdatedAt: timestamp("rate_updated_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("products_name_size_once").on(sql`lower(${t.name})`, sql`lower(coalesce(${t.size}, ''))`),
    check("products_rate_chk", sql`${t.rate} is null or ${t.rate} >= 0`),
    check("products_name_chk", sql`length(trim(${t.name})) > 0`),
  ],
);

// ── Payments ───────────────────────────────────────────────────────────────

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey(),
    number: text("number").notNull().unique(),
    direction: text("direction").notNull(),
    partyId: uuid("party_id").notNull().references(() => parties.id, { onDelete: "restrict" }),
    paymentDate: date("payment_date").notNull(),
    totalAmount: money("total_amount").notNull(),
    status: text("status").notNull().default("POSTED"),
    reference: text("reference"),
    notes: text("notes"),
    // D10: a payment can't be recorded twice
    idempotencyKey: uuid("idempotency_key").notNull().unique(),
    ...createdCols,
  },
  (t) => [
    check("payments_direction_chk", sql`${t.direction} in ('RECEIPT','DISBURSEMENT')`),
    check("payments_status_chk", sql`${t.status} in ('POSTED','REVERSED')`),
    check("payments_amount_chk", sql`${t.totalAmount} > 0`),
    index("payments_party_date").on(t.partyId, t.paymentDate),
  ],
);

export const paymentLines = pgTable(
  "payment_lines",
  {
    id: uuid("id").primaryKey(),
    paymentId: uuid("payment_id").notNull().references(() => payments.id, { onDelete: "restrict" }),
    method: text("method").notNull(),
    accountId: uuid("account_id").notNull().references(() => accounts.id, { onDelete: "restrict" }),
    amount: money("amount").notNull(),
    externalRef: text("external_ref"),
  },
  (t) => [
    check("payment_lines_method_chk", sql`${t.method} in ('CASH','BANK_TRANSFER','CHEQUE','RAAST','JAZZCASH','EASYPAISA','CARD')`),
    check("payment_lines_amount_chk", sql`${t.amount} > 0`),
  ],
);

export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: uuid("id").primaryKey(),
    paymentId: uuid("payment_id").notNull().references(() => payments.id, { onDelete: "restrict" }),
    documentType: text("document_type").notNull(),
    documentId: uuid("document_id").notNull(),
    amount: money("amount").notNull(),
    ...createdCols,
  },
  (t) => [
    check("payment_allocations_type_chk", sql`${t.documentType} in ('SALES_INVOICE')`),
    check("payment_allocations_amount_chk", sql`${t.amount} > 0`),
    index("payment_allocations_document").on(t.documentType, t.documentId),
    index("payment_allocations_payment").on(t.paymentId),
  ],
);
