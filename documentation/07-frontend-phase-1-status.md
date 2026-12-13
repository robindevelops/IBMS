# Frontend Phase 1: Implementation Status and Quality Audit

**Date:** 7 December 2026
**Scope:** the frontend in [`frontend/`](../frontend). Since 13 Dec 2026 the record book (section 00) uses the real backend; the other modules are still the sample-data prototype.
**Read with:** [ADR 0001](../architecture/adr/0001-frontend-phase-1-nextjs-prototype.md), which explains why the frontend uses Next.js and an in-memory store instead of the React + Vite + API design in the architecture document.

> **Everything in the prototype is fictional sample data.**
> - Customers, suppliers, staff, products, prices and every figure on screen are invented. They come from `frontend/src/lib/mock/`.
> - Anything you create, edit or cancel is kept only in the open browser tab and disappears on reload. The app says so in every success message ("… (demo) … saved in this browser session only").
> - Nothing here is a real business transaction, and nothing is sent anywhere.

> **Naming:** "Frontend Phase 1" is not the same as "Phase 1: Platform and master data" in the [development roadmap](05-development-roadmap.md). That roadmap phase includes authentication, the database posting engines and backups, and none of it is built.

---

## 00. Record book connected to the real backend (13 Dec 2026)

The record-book screens now work on real data through the API in [`backend/`](../backend/README.md). The rest of the app is unchanged and still runs on sample data.

| Screen | Route | Now |
|---|---|---|
| Sign in / sign out | any page | Login screen in front of the whole app; server sessions; shows a clear message if the API isn't running |
| Dashboard | `/` | Billed / revenue / received for today, month, year, all; money to come in; 12-month chart; who owes most; latest bills. Counter staff see shortcuts instead of figures |
| Customer Khata | `/customers`, `/customers/outstanding`, `/customers/new`, `/customers/[id]`, `/customers/[id]/edit` | Add and edit customers (duplicate-phone warning, edit-conflict protection), opening balance from the paper khata, khata statement with running balance, bills and payments tabs |
| Bills | `/bills`, `/bills/new`, `/bills/[id]` | Register with date and payment filters; **Record a bill** from the bill book (qty × rate or lump sum, Urdu text, discount, charges, book number, money paid at the counter); bill detail with payments; cancel with a reason |
| Payments Received | `/sales/payments`, `/sales/payments/[id]` | Record a payment (split across methods; oldest bills first, chosen bills, or not applied); apply later to bills; reverse with a reason |
| Cash & Bank Accounts | `/money-accounts` | Cash in Shop plus the shop's own bank accounts and wallets (added by name) |

**Added later on 13 Dec 2026 (owner's requests):**
- **Print bill** (`/bills/[id]/print`): the shop's bill page design filled in from the bill, with a "text only" mode for printing on the real pre-printed pages. Positions are estimated (A5 assumed) until a blank page is measured.
- **Edit bill** (`/bills/[id]/edit`, Owner and Admin): change date, book no., lines, discount, charges, notes, with a required reason. The bill page shows the change history; the khata shows the old amount taken out and the corrected amount added. The customer can't be changed, and the total can't go below what's already paid.
- **Items & Rates** (`/items`): 44 items with sizes from the shop's website (no prices copied; the site's prices were dated July 2026). Owner, Admin and Accountant can set today's rate, add items, or hide them. On a bill, typing in the description suggests items and fills unit and rate; anything else can still be typed. Changing a rate never changes old bills.
- Checked: backend 42/42 tests; frontend type check, lint (0 errors), 45/45 unit tests, build. In the browser on the test database: set a rate, picked an item plus a typed line on a new bill, edited the quantity, and confirmed the history and khata (12,000 + 15,910 = 27,910).

**Kept, not deleted:** the previous sample-data versions of these screens (`src/features/customers`, `src/features/bills`, `src/features/dashboard`, `src/features/sales/payments-view.tsx`) are still in the code but no longer routed. Sample modules that link to a customer or bill by a sample id (e.g. `cus-1`) now show "not found in the record book", by design.

**Checked on 13 Dec 2026** (API pointed at the disposable `ibms_test` database, fictional records only):
- `npx tsc --noEmit` clean; `eslint` 0 errors (the 7 known warnings); `vitest` 45/45; `next build` succeeded. Backend: 32/32 integration tests.
- In the browser: signed in; added a test customer with a Rs 25,000 opening balance; recorded a bill of Rs 52,000 (Urdu line, qty × rate line, lump-sum line) with Rs 20,000 paid at the counter → shown as Partially paid, Rs 32,000 pending; recorded Rs 40,000 more from the bill page → bill Paid, khata 25,000 + 52,000 − 60,000 = **Rs 17,000**; dashboard today showed billed 52,000 / received 60,000; sign-out ends the session.
- No page overflow at 1024 px or 375 px on the record-book pages; sample pages show the banner.
- Not checked in the browser: cancelling a bill and reversing a payment (covered by the backend tests), and the counter-staff (SALES) view.

---

## 0. Current focus: business record book (updated 13 Dec 2026)

The owner asked for IBMS to work first as a **business record and financial overview system**, not a POS or stock system. It should answer three questions:

1. **Customers:** who owes us, how much, and what is in their khata?
2. **Bills:** which bills are recorded, and what is their payment status?
3. **Performance:** how much revenue, and how much money actually received?

**What changed.** Nothing was deleted. Every route, module and data record is still there.

- **Navigation.** The sidebar now leads with Records (Customer Khata, Bills, Payments Received) and Finance (Accounts, Expenses, Reports). Sales, Purchases, Inventory, Suppliers and Press Machines sit under **Other modules**. The header's quick actions and search follow the same order.
- **Bills (new pages).**
  - `/bills` is a register of every recorded bill: bill amount, paid, returns and pending, with a Paid / Partially paid / Pending / Cancelled status. You can search by customer name, phone or bill number, filter by date range, payment status, customer type and bill type, and export to CSV.
  - `/bills/[id]` shows one bill as a record: the items, the payment record (paid with the bill, cleared by later payments, returns, pending) and a link to the customer's khata. The printable invoice is still at `/sales/invoices/[id]`.
- **Customer khata.**
  - Each customer page shows the outstanding balance, total billed, total received and the bills not fully paid.
  - A "How the balance adds up" line shows: opening + billed − returns − received + refunds = balance.
  - The Bills tab shows paid and pending per bill.
  - The customer list adds Total billed and Received columns.
- **Dashboard.** Rebuilt around three separate figures:
  - headline cards: customers owe us, revenue this year, received this year, revenue this month;
  - a Billed / Revenue / Received table for today, this month, this year and all records, with written definitions;
  - money still to come in;
  - a 12-month revenue and received chart;
  - a customer-wise "who owes us most" table;
  - the latest bills.
  - Profit, stock and machine figures moved off the dashboard. They are still on their own pages.
- **Definitions** (code: `frontend/src/lib/domain/finance.ts`, tests: `finance.test.ts`):
  - **Billed:** full bill value including tax and charges, by bill date. Cancelled bills are excluded.
  - **Revenue:** net sales income from the journal, i.e. bill value without sales tax, minus returns and discounts.
  - **Received:** customer receipts by payment date, less refunds.
  - **Pending:** what customers still owe, allocated to bills oldest-first (FIFO). Money taken with a bill counts against that bill first.

**Open decisions**

- **Data.** All figures are still the fictional sample data. Per the owner's instruction, no new fake records were added. Real records need the backend and database, which have not been approved or started.
- **Recording bills.** The owner's existing invoicing process is different, so bills need a simple "record a bill" form: customer, bill number, date, amount, amount paid. Until that exists, the only way to add a bill is the POS-style New Sale screen. How a recorded bill should relate to stock and profit has to be decided first.

---

## 1. Completed pages

There are 72 page routes under `frontend/src/app/(app)/`, plus the error, loading and not-found pages. Every route below was opened in the browser on the production build on 7 Dec 2026 and rendered its page heading.

| Module | Pages |
|---|---|
| Dashboard | `/`: financial overview. Customers owe us, revenue and received this year, revenue this month; a billed / revenue / received table for today, month, year and all records; money still to come in; 12-month revenue and received chart; who owes us most; latest bills. See section 0. |
| Bills | Bill register (`/bills`) and bill record (`/bills/[id]`). See section 0. |
| Sales | Overview · New Sale (POS-style billing with invoice preview and print) · All Invoices · Invoice detail (print, receive payment, return, cancel) · Sales Returns · Payment History |
| Inventory | Overview · Products · Product detail (stock card) · Add/Edit Product · Categories · Warehouses · Stock Movements · Stock Adjustments · Low Stock · Stock Valuation |
| Customers | Khata list (billed, received, balance) · Detail (balance breakdown, khata statement, bills with paid and pending, payments, statement print) · Add/Edit · Outstanding Balances |
| Suppliers | List · Detail (ledger, bills, payments) · Add/Edit · Supplier Outstanding |
| Purchases | Overview · New Purchase (bill) · All Purchases · Purchase bill detail · Purchase Orders · Purchase Returns |
| Accounts | Overview (with a "books check") · Cash Accounts · Bank Accounts · Receivables · Payables · Journal Entries · Journal entry detail · Account ledger (`?account=`) · Financial Reports (P&L, Balance Sheet, Trial Balance) |
| Expenses | Overview · All Expenses · Expense detail · Add Expense · Categories |
| Press Machines | Overview · Machine profiles (3) · Job Orders · Job detail · New Job · Active Jobs · Completed Jobs · Maintenance · Machine Revenue |
| Reports | Catalogue · 11 reports: Sales Register, Sales Returns, Purchases, Inventory, Stock Movement, Profit & Loss, Cash Book, Expenses, Customer Balances, Supplier Balances, Machines. A Sales Tax report is listed as **planned** and does not open. |
| Employees | List · Profile · Add/Edit · Roles · Permissions matrix |
| Settings | Business Profile · Invoice · Currency · Tax · Users · Roles & Permissions · Notifications · System Preferences |

## 2. Folder structure

```
frontend/
├── scripts/                 gen-pages.py + pages-*.txt: generates thin page.tsx wrappers (skips existing files)
└── src/
    ├── app/
    │   ├── layout.tsx       root layout, DataProvider, toaster
    │   ├── not-found.tsx
    │   └── (app)/           sidebar + header shell; one folder per route; error.tsx, loading.tsx
    ├── features/<module>/   client views and dialogs for each module (accounts, customers, dashboard,
    │                        employees, expenses, inventory, machines, purchases, reports, sales,
    │                        settings, suppliers)
    ├── components/
    │   ├── ui/              shadcn/ui primitives
    │   ├── shared/          DataTable, PageHeader, StatCard, Money, NumberInput, DateRangePicker,
    │   │                    FilterDropdown, SearchInput, StatusBadge, states, misc (InfoNote, DemoBadge,
    │   │                    FutureFeatureButton, ConfirmDialog …)
    │   ├── business/        cross-module business widgets (customer selector, payment dialog, invoice document …)
    │   ├── charts/          Recharts wrappers
    │   ├── layout/          app-sidebar, app-header, nav-config
    │   └── brand/
    ├── lib/
    │   ├── mock/            FICTIONAL seed data: organization.ts, catalog.ts, generate.ts (deterministic)
    │   ├── data/            state.ts (shape), store.tsx (useData: state, derived, actions), selectors.ts
    │   └── domain/          pure business logic + unit tests: money, dates, invoice, stock, ledger,
    │                        journal (double entry), parties, machines, format
    ├── hooks/
    └── types/domain.ts      all business entity types
```

**Rules the code follows**
- Mock data exists only in `lib/mock/`. Components read it through `useData()` and never import it directly.
- Business calculations live in `lib/domain/`, not in components.

## 3. Reusable components

- **DataTable:** search, column sorting, filters, pagination with a rows-per-page setting, row click, footer totals, CSV export on many pages, empty states.
- **Page and layout pieces:** PageHeader (breadcrumbs, actions), StatCard, SectionCard, DetailList.
- **Form controls:**
  - Field: label, error and hint, wired to React Hook Form.
  - NumberInput: grouped digits, decimals.
  - DateRangePicker: presets including "This fiscal year" (July start).
- **Money and status display:**
  - Money: Rs formatting, optional colour for profit and loss.
  - StatusBadge.
  - LoadingState, EmptyState, RecordNotFound.
- **Demo-honesty pieces:**
  - DemoBadge: marks records created in this session. Seeded records are labelled "Sample data".
  - FutureFeatureButton: opens an explanation instead of doing nothing.
  - InfoNote.
  - ConfirmDialog: can require a reason.
- **Business widgets** (`components/business/`):
  - CustomerSelector: walk-in or khata customers, with balance and credit limit shown.
  - ProductSelector: search by name, size, thickness or SKU, with stock shown.
  - PaymentDialog: receive or pay, with method and account.
  - InvoiceDocument and InvoiceSummary: printable A4 layout.
  - LedgerStatement: khata and supplier statements with a running balance.
  - AgingTable.
- **Charts** (`components/charts/`): trend, bar and ranking charts built on Recharts.
- **App shell:**
  - Collapsible sidebar with module groups.
  - Global search (Ctrl K) over pages, products, customers, suppliers and invoices.
  - Quick actions menu and keyboard shortcuts on New Sale (F3, F4, F9).

**Visual design (refreshed 7 Dec 2026, styled after reference dashboards the owner supplied)**
- Light, airy layout: white sidebar with section labels (Overview, Trading, Parties, Finance, Operations, Administration) and tinted pills for the current page; a taller header with rounded icon buttons.
- Rounded-2xl cards with soft shadows; KPI cards with pastel icon tiles, change-vs-previous pills, and a near-black "featured" card for the dashboard's headline figure. The dashboard was then trimmed to essentials at the owner's request.
- Charts: dark tooltips, rounded bars, the latest month highlighted on the dashboard, a donut with the total in the centre, and one-line axis labels (1.35Cr, 90L).
- Quieter tables (sentence-case headers, light row dividers), pill status badges with a status dot, segmented tabs, 36 px form controls.
- Colours follow the reference designs at the owner's request: violet primary, warm orange accent, cyan, lavender and pastel tints, and a near-black headline card. All of them are design tokens in `frontend/src/app/globals.css`, so changing the palette is a one-file edit. No dependencies were added and no behaviour changed.

## 4. Features

All of these work against the in-memory store and update every dependent screen.

**Selling and receiving**
- **Selling:** walk-in and khata customers; lines in kg, sheet, piece and similar units; line and invoice discounts; extra charges; credit-limit warning; partial payment; print.
- **Receipts:** payments settle the oldest invoices first (FIFO).
- **Returns:** to stock, settled as a cash refund or a khata credit.
- **Invoice cancel:** reversal with a required reason; blocked when the invoice has returns.

**Buying and stock**
- **Purchasing:** purchase orders; purchase bills that add stock with a landed cost (freight is shared across lines); purchase returns; supplier payments.
- **Stock:**
  - Stock is calculated from a movement ledger per warehouse.
  - Adjustments record a reason.
  - Moving-average cost.
  - Low-stock list and valuation.
  - The app blocks sales of more than the available stock.

**Money and books**
- **Double-entry books:**
  - Every sale, purchase, receipt, payment, return, expense and transfer posts a balanced journal entry. Opening balances post one too.
  - Trial balance, P&L with previous-period comparison, and a balance sheet that balances.
  - Account ledgers with opening and closing balances.
- **Self-checks:** the Accounts overview shows whether every entry balances and whether the receivables and payables control accounts equal the customer and supplier sub-ledgers.
- **Cash and bank:** account statements with a running balance; transfers between accounts. Payments and expenses can't take an account below zero on the chosen date.
- **Expenses:** categories; optional link to a machine (required for maintenance); filtering by category, account, machine and receipt.

**Press machines**
- Jobs move from Waiting to Running to Completed, or to Cancelled with a reason.
- A completed job can be turned into a service invoice.
- Utilisation, working days (excluding the weekly closing day), revenue per machine (from the journal), machine-linked expenses, maintenance log and machine status.

**Reports**
- Date ranges and filters; group by day, customer, product or salesperson; totals; CSV export; print.

**Employees and settings**
- Employee records with optional system login: username and role, no password field.
- Roles can be copied from another role. The permission matrix saves and discards changes; the Owner column is locked.
- Business profile, invoice, currency, tax, notification and preference settings are validated, saved to the session, and some of them change what the screens show.

## 5. Mock vs not implemented

**Works, but only as a demo (session memory, fictional data)**
- Every create, edit, cancel, return, payment, transfer and settings action listed above.
- Login identity: the app always runs as "Owner (demo)".
- The roles and permission matrix can be edited but **is not enforced anywhere**.

**Marked in the UI as a future backend feature** (FutureFeatureButton)
- **Sales:** saving a bill as a draft or quotation; PDF download; sending invoices on WhatsApp; sending payment reminders on WhatsApp.
- **Stock and imports:** stock transfers between warehouses; importing products from Excel; importing customers and opening balances from Excel.
- **Accounts:** bank reconciliation; manual journal vouchers (with approval).
- **Expenses:** reversing an expense (with approval); attaching receipt photos.
- **Users and settings:** sending a password reset link; signing a user out of all devices; logo upload.

**Stored in settings but not yet used by the screens** (marked "not wired")
- Invoice number prefix.
- "Prices include tax".
- The four notification toggles: low stock, cheques due, approvals waiting, daily summary.
- Date format, fiscal-year start and language.

**Not built at all**
- Backend, database, real authentication, 2FA, audit log, backups.
- Persistence across reloads.
- Payroll and attendance.
- 80 mm thermal print layout. The setting is labelled "not built yet".
- Urdu (RTL) interface and i18n strings.
- FBR Digital Invoicing and the sales-tax report. **The prototype is not FBR-compliant and does not claim to be.** The Tax settings page says so.
- Cheque lifecycle (post-dated cheques).
- Choosing which invoices a payment settles (only FIFO).
- Approval workflows.

## 6. Dependencies

From `frontend/package.json`:

- **Framework:** Next.js 16.5.0 (Turbopack), React 19.3.1, TypeScript 5.
- **Styling and UI:** Tailwind CSS 4.3.3, `tw-animate-css`, shadcn/ui 4.24 (with `radix-ui`, `class-variance-authority`, and `cn`, the class-merging helper this shadcn version installs), `lucide-react`, `next-themes`, `sonner` (toasts), `cmdk` (command palette).
- **Charts:** Recharts 3.
- **Forms:** React Hook Form 7, Zod 4, `@hookform/resolvers`.
- **Dev tools:** ESLint 10 with `eslint-config-next`, Vitest 5.

There is no backend dependency, database driver, analytics, or third-party network call. The frontend contains no secrets or API keys.

## 7. Build, type, lint and test results

Re-run on 13 Dec 2026 after the record-book refocus: type check passed; lint 0 errors, 7 warnings (the same RHF warnings); **5 files, 45 tests passed**; production build passed, **88/88** static pages. The dashboard, bills list and bill detail, the customer list and customer khata were checked in the browser at desktop, 1024 px and 375 px, with no page-level overflow and no console errors.

The original results from 7 Dec 2026:

| Check | Command (in `frontend/`) | Result |
|---|---|---|
| Type check | `npm run typecheck` | **Passed**, no errors |
| Lint | `npm run lint` | **0 errors, 7 warnings**. All 7 are `react-hooks/incompatible-library`, about React Hook Form's `watch()` in the payment dialog, transfer dialog and the customer, employee, expense, product and machine-job forms. They mean the React Compiler skips optimising those components. They are not bugs. |
| Unit tests | `npm test` | **4 files, 39 tests passed** |
| Production build | `npm run build` | **Passed**, 86/86 static pages generated |
| Browser check | manual, built-in browser | 68 routes opened on the production build. All rendered. 44 pages measured at 375 px phone width; the 3 that overflowed (header search, invoice detail, purchase bill detail) were fixed and re-measured. |

**What the unit tests cover**
- Money rounding.
- Invoice totals, discounts and charges.
- Party validation: phone and CNIC.
- Consistency of the whole sample data set:
  - stock never goes negative;
  - every journal entry balances;
  - receivables and payables control accounts equal the sub-ledgers;
  - no cash or bank account goes below zero on any day.
- Account ledger opening and closing balances.
- The balance sheet equation on three dates.
- Machine working days.

**What is not covered**
- There are no automated UI or end-to-end tests. Flows were checked by hand in the browser: New Sale, receive payment, expense, machine job to invoice, transfers, settings saves.

## 8. Known issues and limitations

**Data and accounting**
1. **Data resets on reload.** By design for this phase.
2. **Average cost is a simplification.**
   - Sample opening stock uses a fixed average cost. The inventory account in the books can therefore differ from the valuation computed from movements.
   - Valuation "as of" a past date uses the current average cost.
3. **Journal entry numbers aren't stable.** They are assigned in date order when the journal is derived, so adding a back-dated document renumbers later entries. A backend must assign numbers once, at posting.
4. **Maintenance log costs are not posted to the accounts.** They are only recorded on the machine. Costs reach the books only when entered as an expense, and the dialog says so.
5. **Payments always settle the oldest invoices first (FIFO).** Payments recorded with a bill settle that bill. There is no manual allocation.

**Machines**
6. **Utilisation assumes the weekly closing day** set in System Preferences (Sunday by default). Real shop hours are still an open question.
7. **About 30 sample machine jobs are "completed, not invoiced".** The sample generator leaves them, so the dashboard and machine KPIs show a large unbilled amount.

**Settings and permissions**
8. **Permissions are not enforced** (see section 5).
9. **Several settings are not yet used** (see section 5).

**Tooling and code**
10. **The dev server can serve stale routes.** A `next dev` server started before new route folders were added served `/purchases/new` as the `[id]` page and `/suppliers/new` as 404. Restarting `next dev` fixes it; the production build routes correctly.
11. **7 lint warnings** (section 7).

## 9. Quality audit summary

| # | Audit item | Status |
|---|---|---|
| 1 | All required modules and subpages exist | Done. All 12 modules have every subpage listed in the brief. The Sales Tax report is planned, not built. |
| 2 | No empty placeholder pages | Done. Every route shows working content or an explanation. |
| 3 | No buttons that do nothing | Done. Unbuilt actions use FutureFeatureButton, which explains the feature. |
| 4 | Mock data centralised and clearly fictional | Done. Only in `lib/mock/`. Records are labelled "Sample data" or "Created in this session". |
| 5 | Mock operations not presented as real | Done. "(demo)" labels and "this browser session only" messages throughout. |
| 6 | Search, filter, sort, pagination, dialogs, CRUD, totals | Done, on all list pages and forms. |
| 7 | Form validation | Done. React Hook Form + Zod on every form, with business rules such as stock limits, credit limits, account balances and unique usernames. |
| 8 | Responsive layout | Checked at 1440 px and 375 px. Phone layout works, but billing is designed for a desktop counter. |
| 9 | Type check, lint, tests, build | Passed (section 7), with 7 lint warnings. |
| 10 | Documentation matches the implementation | This document, ADR 0001, `frontend/README.md` and the root README were updated. |

## 10. Recommended next phase

1. **Review the prototype with the family and counter staff.** Use their feedback to settle open questions:
   - units and pricing by weight or by sheet;
   - the khata workflow;
   - machine pricing;
   - which settings matter.
2. **Make the framework decision** in ADR 0001: keep Next.js as a static export, or move to Vite. Then set up git and CI that runs typecheck, lint, test and build.
3. **Start roadmap Phase 0 and Phase 1 on the backend:**
   - authentication with server-enforced permissions;
   - PostgreSQL with the stock and general-ledger posting engines;
   - idempotency and the audit log;
   - backups before any real data.

   The rules in `frontend/src/lib/domain/` and the consistency tests are the reference behaviour the posting engines must match.
4. **Replace `useData()` actions with API calls one module at a time,** starting with master data (products, customers, suppliers), then sales and khata.
5. **Add end-to-end tests (Playwright)** for the billing, payment and return flows once data persists.
6. **Do FBR Digital Invoicing work** only after the tax consultant confirms whether the business is registered. See the [FBR research](../research/03-fbr-and-tax-research.md).
