# Task 7: UI/UX Plan

## 1. Who uses the system, and where

| User | Device | What they do most | Design implication |
|---|---|---|---|
| Counter salesman | Desktop PC, keyboard, maybe scanner | Create invoices all day, look up stock and prices | **Keyboard-first billing**, big readable numbers, minimal clicks |
| Owner | Phone + office PC | Dashboard, khata, approvals, cash position | Mobile-friendly dashboard and approvals |
| Accountant | Desktop | Payments, expenses, reports, statements | Dense tables, filters, exports |
| Inventory manager | Desktop/tablet in the godown | Receive stock, adjustments, counts | Tablet-friendly forms, large touch targets |
| Machine operator | Phone/tablet near the machines | Start/stop jobs | Very simple job screen, big buttons |

Many staff may be more comfortable in Urdu. Version 1 is English, but every label goes through translation keys, product names can have an Urdu name, and the layout is ready for RTL.

## 2. Navigation structure (sidebar)

Items appear only if the user's role has permission.

```
🏠 Dashboard
🧾 Sales
    New Sale  (shortcut: F2, from anywhere)
    Invoices
    Returns
    Quotations            (Phase 5)
    Delivery Challans     (Phase 5, if needed)
👥 Customers
    All Customers
    Receive Payment
    Khata / Statements
    Ageing & Reminders    (Phase 4)
📦 Inventory
    Products
    Stock On Hand
    Stock Movements
    Adjustments
    Stock Count           (Phase 4)
    Transfers             (if >1 location)
    Cutting / Conversion  (if confirmed)
🚚 Purchasing
    Purchase Bills
    Purchase Returns
    Purchase Orders       (Phase 4, if needed)
    Suppliers
    Pay Supplier
⚙️ Press Machines         (Phase 3)
    Job Board
    Jobs
    Machines & Rates
    Maintenance
💰 Accounts
    Cash & Bank
    Receipts & Payments
    Expenses
    Cheques
    Day Close
    Journal Vouchers      (accountant)
    Chart of Accounts
📊 Reports
    Sales · Inventory · Customers & Suppliers · Financial · Machines · Audit
🛡️ Approvals  (badge with pending count)
🔧 Settings
    Business Profile · Invoice Templates · Users & Roles · Tax · Numbering · Units & Categories · Import Data · Backups status
```

**Global elements:** top bar with **global search** (Ctrl+K: products, customers, invoice numbers), a "New Sale" button, notifications, and a user menu. Breadcrumbs on detail pages.

## 3. Complete page list

| Area | Page | Type | Phase |
|---|---|---|---|
| Auth | Login, 2FA, change password | Form | 1 |
| Dashboard | Dashboard (role-aware) | Cards + charts | 2 (basic), 3 (profit) |
| Sales | New Sale / Edit Draft | **Billing screen** | 2 |
| | Invoice list | Table + filters | 2 |
| | Invoice detail (view, print, cancel, return, share) | Detail | 2 |
| | Print A4 / Print 80mm | Print view | 2 |
| | Sales return create / list / detail | Form / table | 2 |
| | Quotations list / form | | 5 |
| Customers | Customer list | Table | 1 |
| | Customer profile (tabs: Overview, Khata, Invoices, Payments, Returns, Cheques, Machine Jobs, Documents) | Detail with tabs | 2 |
| | Customer form | Form | 1 |
| | Receive payment | Form (modal or page) | 2 |
| | Statement (print/PDF/CSV) | Print view | 2 |
| Inventory | Product list (filter by category, attributes, low stock) | Table | 1 |
| | Product form (attributes driven by category) | Form | 1 |
| | Product detail (tabs: Overview, Stock by location, Movement history, Price history, Sales, Purchases) | Detail | 2 |
| | Stock on hand / valuation | Report-table | 2 |
| | Stock adjustment form / list | Form / table | 2 |
| | Stock count session | Wizard | 4 |
| | Categories, units, attributes, brands, warehouses | Settings tables | 1 |
| Purchasing | Purchase bill list / form / detail | | 2 |
| | Purchase return | | 2 |
| | Supplier list / form / profile (ledger tabs) | | 1–2 |
| | Pay supplier | Form | 2 |
| Machines | Job board (kanban by status, per machine) | Board | 3 |
| | Job form / detail with start/stop timer | | 3 |
| | Machines & rate cards | Settings | 3 |
| | Maintenance log | | 3 |
| Accounts | Cash & bank accounts (balances, ledger) | | 2 |
| | Expense form / list | | 3 |
| | Cheque register (filters: due, deposited, bounced) | | 3 |
| | Day close | Wizard | 3 |
| | Journal voucher | Form | 4 |
| | Chart of accounts | Tree table | 1 |
| Reports | Report catalog → each report (filters, print, export) | | 2–4 |
| Admin | Users & roles (permission matrix) | | 1 |
| | Approvals inbox | List + detail | 2 |
| | Audit log viewer | Table | 3 |
| | Settings pages, data import wizard | | 1 |
| System | 403, 404, error, offline banner | | 1 |

## 4. The billing screen (most important screen)

**Goal:** a 5-line invoice in under 60 seconds, entirely by keyboard. One screen, no page changes.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ New Sale            Draft · Counter 1 · 07-12-2026          [Hold] [Discard]   │
├───────────────────────────────────────────┬──────────────────────────────────┤
│ Customer: [ search name / phone…   (F3) ] │ Customer: Ahmad Trailers          │
│           ( Walk-in )                     │ Balance:   Rs 145,000  ⚠ near limit│
│                                           │ Limit:     Rs 150,000             │
├───────────────────────────────────────────┤ Last purchase: 02-12-2026        │
│ Item search  [ 18g 4x8 GP…        (F4) ]  │                                  │
├───┬─────────────────────┬─────┬──────┬────┼──────┬─────────┬────────┬────────┤
│ # │ Item                │ Qty │ Unit │ kg │ Rate │ Disc    │ Total  │ Stock  │
│ 1 │ GP Sheet 18g 4x8    │ 10  │ Sheet│ 425│ 6,000│ 0       │ 60,000 │ 84 ✓   │
│   │  last rate to cust: 5,950 on 02-12                                       │
│ 2 │ Trailer hinge HD    │ 4   │ Pcs  │  – │ 1,200│ 5%      │  4,560 │ 12 ✓   │
├───┴─────────────────────┴─────┴──────┴────┴──────┴─────────┴────────┴────────┤
│ Charges: Loading [ 500 ]   Notes: [                              ]           │
├──────────────────────────────────────────────────────────────────────────────┤
│ Subtotal 64,800   Discount 240   Charges 500   Tax 0      TOTAL  Rs 65,060   │
│ Received: Cash [ 20,000 ]  Bank [ 0 ]  Cheque [+]     Balance to khata 45,060 │
│                                       [ Save Draft ]  [ POST & PRINT  (F9) ] │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Behaviour:**
- Item search matches SKU, barcode, name and attributes as you type (trigram search). Enter adds the line and focus jumps to Qty, Tab moves along the row, and Enter on the last field opens a new line.
- Live stock check per line (green/amber/red), the last rate charged to this customer, and a discount limit warning.
- For dual-unit items, both sheets and kg are entered. kg is pre-filled from the nominal weight and editable when actual weight is used **[Q 2.2]**.
- The draft auto-saves locally, so a power cut doesn't lose the half-made invoice.
- **POST & PRINT** shows a confirmation summary only when something unusual happens (over credit limit, discount over limit, price below cost). Otherwise it posts and opens the print dialog straight away.
- Printer choice (A4/80mm) is remembered per counter.
- A warning appears when the selling price is **below average cost** (only visible to roles allowed to see cost).

## 5. Design system

| Element | Decision |
|---|---|
| Base | shadcn/ui components (owned in repo) + Tailwind tokens |
| Brand | Ittehad logo and a primary color taken from the existing signboard/logo (to be provided). Neutral grays for surfaces |
| Typography | Inter (Latin) + Noto Nastaliq Urdu or Noto Naskh Arabic (Urdu, later); **tabular numerals** for all amounts so columns align |
| Numbers | Right-aligned; negatives in parentheses or red with a minus; PKR format configurable (lakh grouping option) |
| Status badges | Draft (gray), Posted (green), Cancelled (red, struck), Pending approval (amber), Overdue (red), Cleared/Bounced (cheques) |
| Tables | Sticky header, column chooser, saved filters, row click → detail, bulk export; density toggle (compact for accountants) |
| Forms | Labels above fields, inline validation messages in plain language, required fields marked, keyboard order verified |
| Dialogs | Confirmation for destructive/irreversible actions that states the consequence ("This will reverse stock and khata entries. The invoice will remain visible as Cancelled.") with a reason field where required |
| Empty states | Explain what goes here and offer the primary action ("No purchases yet. Record your first purchase bill.") |
| Loading | Skeletons for tables/cards; spinners only on buttons |
| Errors | Human message + what to do + a reference ID for support; never raw stack traces |
| Accessibility | Visible focus rings, color isn't the only signal, minimum 4.5:1 contrast, works at 125% zoom |
| Responsive | Desktop first for billing/accounting; dashboard, approvals, khata lookup and the machine job board designed mobile-first |

## 6. Key user workflows (screens involved)

1. **Cash sale:** F2 → (Walk-in) → F4 items → amounts → F9 → print. *1 screen.*
2. **Credit sale to a regular customer:** F2 → F3 customer (balance and limit shown) → items → partial cash → F9 → print/WhatsApp. *1 screen.*
3. **Customer pays old balance:** Customers → search → profile → "Receive Payment" (modal) → print receipt. *2 screens.*
4. **Purchase arrives:** Purchasing → New Bill → supplier, bill no., items (sheets + kg), freight → Post. *1 screen.*
5. **Damaged stock:** Inventory → Adjustments → New → reason Damage → items → Submit (→ approval if above threshold).
6. **Machine job:** Machines → Job Board → New Job → Start → … → Complete → "Create Invoice". *1–2 screens.*
7. **Owner morning check (phone):** Dashboard → Approvals → Khata of a customer.
8. **Day close:** Accounts → Day Close → enter counted cash → confirm.
9. **Cancel an invoice:** Invoice detail → Cancel → reason → (approval) → Cancelled + reversal visible.

## 7. Printable documents

| Document | Formats |
|---|---|
| Sales invoice | A4, A5, 80mm thermal |
| Receipt voucher (payment received) | A5, 80mm |
| Payment voucher (paid to supplier/expense) | A5 |
| Customer/supplier statement | A4 (PDF) |
| Credit note / debit note | A4 |
| Delivery challan / gate pass | A5 |
| Machine job card | A5 |
| Quotation | A4 |
| Reports | A4 portrait/landscape |

Templates are configurable: logo, header text, address, phones, NTN/STRN, footer terms, signature block, optional Urdu line, and whether to show previous balance on the invoice (common practice in Pakistani shops: "Previous balance + This bill − Received = New balance").
