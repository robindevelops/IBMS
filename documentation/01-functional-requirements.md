# Task 2: Functional Requirements

## How to read this document

Every requirement has an ID (e.g. `INV-07`) and a priority:

| Priority | Meaning | When it gets built |
|---|---|---|
| **E: Essential** | The business can't run on the system without it. Part of the first go-live (MVP). | Phases 1–2 |
| **I: Important** | Needed for full value and control. Can follow go-live by weeks or months. | Phases 3–5 |
| **F: Future** | Expansion or convenience. Designed for, not built. | Phase 6+ |

Items marked **[Q]** depend on an open question in [../research/02-open-questions.md](../research/02-open-questions.md). Their priority or details may change once the question is answered.

Each module ends with **acceptance criteria**: testable statements that must all hold before the module counts as done.

---

## 1. Cross-cutting requirements (apply to every module)

| ID | Requirement | Priority |
|---|---|---|
| X-01 | All amounts in PKR, stored as exact decimals (never floating point). Display format `Rs 1,25,000.00` or `Rs 125,000.00`, configurable (the lakh/crore grouping is common locally) | E |
| X-02 | All timestamps stored in UTC, displayed in Asia/Karachi. Business dates (invoice date) stored as dates, not timestamps | E |
| X-03 | Every posted financial or stock document is immutable. Corrections happen through linked reversal/adjustment documents | E |
| X-04 | Every create/post action is idempotent (safe to retry) | E |
| X-05 | Every change to important data is written to an audit log (who, when, what, before/after) | E |
| X-06 | Server-side permission checks on every action | E |
| X-07 | Lists support search, filters, sorting, pagination, CSV export | E (CSV) / I (Excel) |
| X-08 | Documents have a status lifecycle: Draft → Posted → Cancelled/Reversed. Only Drafts are editable | E |
| X-09 | Document numbers are sequential per series and year (e.g. `SI-2026-000123`), without gaps once posted | E |
| X-10 | All UI text goes through a translation layer so Urdu (RTL) can be added later without rewriting screens | E (structure) / I (Urdu) |
| X-11 | Accounting periods can be locked; nothing can be posted into a locked period | I |
| X-12 | Attachments (images/PDF) on any document | I |
| X-13 | Loading, empty and error states on every screen | E |

## 2. Dashboard (DSH)

| ID | Requirement | Priority |
|---|---|---|
| DSH-01 | Today's sales (revenue), purchases, expenses, receipts, payments | E |
| DSH-02 | Cash-in-hand and bank balances (from ledger) | E |
| DSH-03 | Total receivables and payables | E |
| DSH-04 | Low-stock list | E |
| DSH-05 | Recent invoices and transactions | E |
| DSH-06 | Date presets: today, yesterday, this week, this month, last month, this year, custom | E |
| DSH-07 | Inventory value at cost | I |
| DSH-08 | Gross profit (revenue − cost of goods sold) and net profit (gross profit − expenses), clearly labeled and kept separate from revenue and cash received | I |
| DSH-09 | Monthly sales and profit charts; period-over-period comparison | I |
| DSH-10 | Top-selling products (by quantity, by revenue, by gross profit) | I |
| DSH-11 | Machine revenue today/this month | I |
| DSH-12 | Role-aware dashboard: a salesman never sees profit or total cash | E |

**Acceptance criteria:** each number on the dashboard matches the corresponding detailed report for the same date range, to the paisa. "Revenue", "Gross profit", "Net profit", "Cash received" and "Credit outstanding" are separate, labeled figures. A user without the `reports.financial` permission sees no profit figures.

## 3. Products and Inventory (INV)

| ID | Requirement | Priority |
|---|---|---|
| INV-01 | Product master: name, SKU (auto or manual, unique), barcode (optional, unique), category/subcategory, brand, description, image, active flag | E |
| INV-02 | Configurable attributes per category (thickness, width, length, material, grade, gauge) instead of fixed columns for every product | E |
| INV-03 | Units master (pcs, sheet, kg, ton, ft, in, m, custom) with fixed conversions between same-dimension units (kg↔ton, ft↔in↔m) | E |
| INV-04 | Per product: one **stock unit** plus optional **alternate units** with a conversion factor (e.g. 1 bundle = 10 sheets) | E |
| INV-05 | **Dual-quantity (catch-weight) tracking** for products such as sheets: stock is tracked in sheets *and* kg; each movement records both; the kg-per-sheet figure may differ per batch [Q 2.1–2.2] | E |
| INV-06 | Selling and purchase price per product per unit, with full **price history** (who changed, when, old/new) | E (history: I) |
| INV-07 | Minimum stock level and reorder level per product per warehouse | E |
| INV-08 | Warehouses/locations (start with one "Main Shop"; the structure supports many) | E |
| INV-09 | Stock movement ledger: every increase/decrease references its source document | E |
| INV-10 | Product history page: all movements with running balance, links to source docs | E |
| INV-11 | Stock adjustment (with reason code: damage, wastage, count correction, theft, found) requiring approval above a threshold | E |
| INV-12 | Opening stock entry (with cost) for go-live | E |
| INV-13 | Physical stock count: freeze snapshot, enter counted quantities, review variances, post adjustments | I |
| INV-14 | Stock transfer between warehouses (dispatch and receive) | I (only if >1 location [Q 2.8]) |
| INV-15 | Valuation by **moving weighted-average cost** | E |
| INV-16 | Landed cost: freight and other purchase costs added to stock cost | I |
| INV-17 | Cutting/conversion: consume one sheet, produce a sold piece + remnant item (with remnant valuation rule) [Q 2.3] | I (may become E) |
| INV-18 | Low-stock alerts | E |
| INV-19 | Dead-stock and slow/fast-moving analysis | I |
| INV-20 | Barcode label printing and scanning | F (scanning works with any USB scanner as keyboard input, so it is cheap to add early) |
| INV-21 | Batch/lot or serial number tracking | F |

**Acceptance criteria:**
- For any product and warehouse, the stock on hand equals the sum of its movements, and a nightly check proves it.
- Posting a sale with insufficient stock is blocked (or allowed only with the `stock.allow_negative` permission, which is off by default).
- Every movement on a product's history page links to its source document.
- The cost of goods sold for a sale is calculated from the weighted-average cost at the moment of posting, and stored on the movement.

## 4. Sales and Billing (SAL)

| ID | Requirement | Priority |
|---|---|---|
| SAL-01 | Single-screen invoice: customer, items, qty, unit, price, discount, tax, totals, payment, notes | E |
| SAL-02 | Walk-in (cash) customer without creating a customer record; name/phone optional | E |
| SAL-03 | Cash sale, credit sale, partial payment, split payment across methods | E |
| SAL-04 | Line discount and invoice discount (amount or %), limited by role | E |
| SAL-05 | Customer-specific prices; last price sold to this customer shown during billing | E (last price) / I (price lists) |
| SAL-06 | Tax lines from configurable tax rules (rate snapshot stored on the invoice line) | E (structure) |
| SAL-07 | Unique sequential invoice number generated at posting | E |
| SAL-08 | Print A4 invoice and 80mm thermal receipt; configurable header, logo, footer, terms | E |
| SAL-09 | Sales return (credit note) against original invoice: restocks items and credits customer or refunds | E |
| SAL-10 | Cancel a posted invoice (with reason and permission): full reversal of stock and accounting, original kept and marked "Cancelled" | E |
| SAL-11 | Customer's outstanding balance and credit limit visible while billing, with warning/block over limit | E (show) / I (block) |
| SAL-12 | Quotation/estimate → convert to invoice | I |
| SAL-13 | Delivery challan / gate pass, partial deliveries against an invoice [Q 4.7] | I |
| SAL-14 | Extra charges on invoice (loading, cutting, transport) posted to income accounts | I [Q 4.6] |
| SAL-15 | Share invoice PDF via WhatsApp (initially a click-to-chat link with PDF link; the WhatsApp Business API later) | I |
| SAL-16 | Hold/park an invoice and resume | I |
| SAL-17 | Sales order / booking with advance payment | F |

**Acceptance criteria:**
- A salesman can create and print a 5-line cash invoice in under 60 seconds using only the keyboard.
- Posting an invoice creates exactly one stock movement per item line and exactly one balanced journal entry, in one database transaction.
- Submitting the same invoice twice (double-click, network retry) results in one invoice.
- A cancelled invoice remains visible and printable with a "CANCELLED" watermark. Its reversal entries are visible in the customer ledger and stock history.
- Returning more than was sold on the original invoice is blocked.

## 5. Customers and Khata (CUS)

| ID | Requirement | Priority |
|---|---|---|
| CUS-01 | Customer profile: code, name, business name, phones (multiple), address, city, CNIC/NTN/STRN (optional), type (retail, wholesale, trailer maker, machine customer…), credit limit, payment terms, notes, status | E |
| CUS-02 | Opening balance (dated, as a journal entry against an opening-balance equity account) | E |
| CUS-03 | **Khata (ledger):** chronological debit/credit/running balance from posted transactions only | E |
| CUS-04 | Statement for a date range: opening balance, transactions, closing balance; print/PDF/CSV | E |
| CUS-05 | Receive payment against the account; optionally allocate to specific invoices | E (receive) / I (allocation) |
| CUS-06 | Customer profile tabs: invoices, payments, returns, cheques, machine jobs, documents | E |
| CUS-07 | Ageing report (0–30, 31–60, 61–90, 90+ days) | I |
| CUS-08 | Payment reminders (WhatsApp/SMS message templates) | I |
| CUS-09 | Duplicate-customer detection by phone number | E |
| CUS-10 | One party can be both customer and supplier, with separate receivable/payable sub-ledgers and an optional net view | I |

**Acceptance criteria:** the khata closing balance equals the sum of the customer's journal lines on the receivables control account. No screen lets a user type a balance directly. The statement for any date range starts with the correct opening balance carried from the previous period.

## 6. Suppliers (SUP) and Purchasing (PUR)

| ID | Requirement | Priority |
|---|---|---|
| SUP-01 | Supplier profile: as customer plus bank details, NTN/STRN | E |
| SUP-02 | Supplier ledger and statement (same engine as the khata) | E |
| SUP-03 | Supplier opening balances | E |
| PUR-01 | Purchase invoice (bill) entry: supplier, supplier's bill number (unique per supplier), date, items, qty in both units for catch-weight items, rate, discounts, tax, freight | E |
| PUR-02 | Posting a purchase increases stock and supplier payable and updates average cost | E |
| PUR-03 | Payment to supplier (cash/bank/cheque), partial payments | E |
| PUR-04 | Purchase return (debit note) | E |
| PUR-05 | Purchase order → goods received note (GRN) → bill, with three-way matching | I [Q 5.1] |
| PUR-06 | Freight/additional cost allocation to items by value, quantity or weight | I |
| PUR-07 | Supplier price history per product | I |
| PUR-08 | Supplier ageing and payment reminders | I |

**Acceptance criteria:** the same supplier bill number can't be entered twice for the same supplier. After a purchase is posted, product stock, average cost and supplier balance are all updated in one transaction. The supplier ledger balance equals the sum of the supplier's payables journal lines.

## 7. Accounts and Finance (ACC)

| ID | Requirement | Priority |
|---|---|---|
| ACC-01 | Chart of accounts (assets, liabilities, equity, income, expense), seeded with a sensible default that the accountant can change | E |
| ACC-02 | Double-entry journal; every posted entry balances (total debit = total credit), enforced in the database | E |
| ACC-03 | Cash accounts (main cash, petty cash) and bank accounts | E |
| ACC-04 | Receipts, payments, and transfers between cash/bank accounts | E |
| ACC-05 | Expenses with category, amount, date, method, description, receipt attachment, recorded-by | E |
| ACC-06 | Owner capital and drawings | E |
| ACC-07 | **Cheque register:** received/issued cheques with bank, number, due date; status Pending → Deposited → Cleared / Bounced; bounce reverses the receipt and re-debits the customer | I (E if many PDCs [Q 4.4]) |
| ACC-08 | Daily cash report and **day close** (counted cash vs system cash, difference recorded) | E (report) / I (close) |
| ACC-09 | Manual journal voucher (accountant only, with approval) | I |
| ACC-10 | Trial balance | E |
| ACC-11 | Income statement (P&L) and balance sheet | I |
| ACC-12 | Cash flow statement | I |
| ACC-13 | Bank reconciliation | F |
| ACC-14 | Period lock / year-end close | I |
| ACC-15 | Employee advances (as receivable from employee) | I |

**Acceptance criteria:** the trial balance always balances. The balance sheet equation (Assets = Liabilities + Equity, including current-period profit) holds for any date. Every report figure can be drilled down to the journal lines behind it.

## 8. Press Machines (MCH)

Details depend heavily on Group 3 questions. The design supports both rental and job-work models.

| ID | Requirement | Priority |
|---|---|---|
| MCH-01 | Machine register: code, name, type, capacity, purchase date, status (active, under maintenance, retired) | E |
| MCH-02 | Job: customer, machine, description, material (customer's or ours), quantity + unit, start/end, status (New → In progress → Completed → Invoiced / Cancelled) | E |
| MCH-03 | **Configurable pricing models** per machine/job: per hour, per day, per piece, per kg/ton, fixed per job, with default rates per machine and per customer overrides | E |
| MCH-04 | Time logging (start/stop) for time-based jobs | E if rental [Q 3.2] |
| MCH-05 | Job billing: completed job → service invoice → customer khata (same khata as shop sales) | E |
| MCH-06 | Advance payments against a job | I |
| MCH-07 | Maintenance log: date, type (preventive/breakdown), parts used (from inventory), cost, downtime hours | I |
| MCH-08 | Reports: revenue per machine, per customer, utilization (hours used ÷ available hours), maintenance cost, profit per machine | I |
| MCH-09 | Operator assignment and operator productivity | F (I if operators are paid per job) |

**Acceptance criteria:** machine service revenue posts to its own income account per machine, so revenue per machine comes from the ledger. Parts used in maintenance reduce stock and post to that machine's maintenance expense. A job can't be invoiced twice.

## 9. Reports (RPT)

Required now (E): daily sales, sales by date range/product/customer/salesman, stock on hand, stock valuation, low stock, stock movement, customer and supplier balances, customer/supplier statements, daily cash report, expense report, trial balance.

Important (I): sales by category; gross profit by product/customer/invoice; dead stock; fast/slow-moving; ageing; P&L; balance sheet; cash flow; machine reports; price history; audit-log report.

All reports: filters, print layout, CSV export (E), Excel export (I), and the same numbers as the dashboard.

## 10. Administration, users and controls (ADM)

| ID | Requirement | Priority |
|---|---|---|
| ADM-01 | Users, roles, permissions; predefined roles: Owner, Administrator, Accountant, Salesman, Inventory Manager, Machine Operator | E |
| ADM-02 | Login with username/password; optional 2FA (TOTP) for Owner/Admin | E (login) / I (2FA) |
| ADM-03 | Audit log viewer (owner/admin) | E (logging) / I (viewer) |
| ADM-04 | Approval workflow for: invoice cancellation, return without original invoice, discount above limit, stock adjustment above threshold, price change, backdated entries | I (E for cancellation and stock adjustment) |
| ADM-05 | Business settings: name, logo, address, phones, NTN/STRN, invoice templates, number series, tax rules, currency format | E |
| ADM-06 | Data import (CSV) for products, customers, suppliers, opening balances, with dry-run validation | E |
| ADM-07 | Automatic encrypted daily backups, off-site, with tested restore | E |
| ADM-08 | Notifications in the app (low stock, approvals pending, cheques due) | I |
| ADM-09 | Employees (basic): profile, salary, advances; full payroll later | I / F |
| ADM-10 | Multi-branch (branch as a dimension on documents and accounts) | F (the data model leaves room for it from day 1) |

## 11. Part 3 extra features: now or later?

| # | Feature | Decision | Reason |
|---|---|---|---|
| 1 | Employee management | **Later (basic in Phase 5)** | Salaries and advances first; payroll is a separate project |
| 2 | Users, roles, permissions | **Now** | Control and accountability from day one |
| 3 | Multiple warehouses | **Data model now, UI when needed** | Cheap to design in, expensive to add later |
| 4 | Multiple branches | **Later** (leave room in the model) | Not needed today |
| 5 | Barcode scanning | **Early-ish (Phase 5)** | Scanners act as keyboards. Useful for parts, less for sheets |
| 6 | WhatsApp invoice sharing | **Phase 5** | High value in Pakistan. Start with a click-to-chat link |
| 7 | Customer payment reminders | **Phase 5** | Directly improves cash flow |
| 8 | Supplier payment reminders | **Phase 5** (internal alerts) | Internal only |
| 9 | Audit logs | **Now** | Essential for trust and fraud prevention |
| 10 | Document attachments | **Phase 3** | Expense receipts, supplier bills |
| 11 | Automatic backups | **Now, before go-live** | Non-negotiable |
| 12 | Data import/export | **Now** (import for go-live, CSV export) | Go-live needs it |
| 13 | FBR integration | **Depends on Q1.1.** If sales-tax registered, it is legally required now; otherwise later | See FBR research |
| 14 | Tax configuration | **Structure now** | Hard-coded tax would need rewrites later |
| 15 | Advanced costing (FIFO, landed cost) | **Weighted average now; landed cost Phase 3; FIFO not planned** | Weighted average is simpler, standard and accepted |
| 16 | Approval workflows | **Now for cancellations and stock adjustments; generic engine later** | Biggest fraud and error risks first |
| 17 | Product price history | **Now** (it's just an audit table) | Cheap; rates change often |
| 18 | Customer-specific pricing | **Last-price-to-customer now; price lists later** | Covers most needs simply |
| 19 | Notifications and alerts | **In-app in Phase 4–5** | Not needed before core works |

## 12. Explicit non-goals for the first release

- No e-commerce website or customer portal.
- No native mobile app (the web app will be responsive).
- No full payroll, attendance or HR.
- No manufacturing/BOM.
- No offline-first sync (see the architecture document for the outage plan).
- No microservices.
