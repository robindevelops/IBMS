# Task 9: Development Roadmap

## Assumptions behind the estimates

- **One developer** (the CS student), working roughly full-time, using AI assistance, plus part-time input from the family and an accountant.
- Estimates are **ranges in calendar weeks**. In practice, discovery answers, exam periods and shop rush seasons will move them. Complexity is rated **S / M / L / XL**.
- **A phase is complete only when its completion criteria are met**, not when the code exists.

## Overview

```mermaid
gantt
    dateFormat  YYYY-MM-DD
    axisFormat  %b %Y
    title Indicative timeline (starting after blueprint approval)
    section Foundation
    Phase 0 Discovery & sign-off      :p0, 2026-12-14, 3w
    Phase 1 Platform & master data    :p1, after p0, 7w
    section MVP
    Phase 2 Core trading + khata      :p2, after p1, 10w
    Go-live + parallel run            :milestone, after p2, 0d
    section Growth
    Phase 3 Accounts, expenses, machines :p3, after p2, 7w
    Phase 4 Control & reporting       :p4, after p3, 6w
    Phase 5 Productivity & reach      :p5, after p4, 6w
    section Future
    Phase 6 Expansion                 :p6, after p5, 8w
```

> **The MVP go-live is about 5 months after approval.** After that, the family uses the system daily while later phases are added.
> If Ittehad is sales-tax registered, **FBR Digital Invoicing moves into Phase 2** and adds roughly 3–5 weeks, depending on the integrator.

---

## Phase 0: Discovery, sign-off and engineering setup (2–3 weeks, M)

**Features / work**
- Answer open-question Groups 1–3 (blocking) and as many of 4–7 as possible.
- Visit the shop for a day: watch a real sale, purchase and machine job; photograph a real invoice, khata page and supplier bill.
- Tax consultant reviews FBR applicability, chart of accounts and tax setup.
- Finalize the data model for products/units and machines.
- Set up: git repository (private), monorepo skeleton, CI (lint, type-check, test), Docker Compose dev environment, staging server, error tracking, coding conventions, Architecture Decision Records (ADRs).
- Clickable wireframes of the billing screen, tested with the counter staff.

**Dependencies:** family availability; accountant/tax consultant.
**Testing:** none (no product code yet); CI pipeline proven with a hello-world test.
**Completion criteria:** requirements and architecture documents approved in writing by the owner; the billing wireframe accepted by a real salesman; hosting decision made; CI green.

## Phase 1: Platform and master data (6–8 weeks, L)

**Features**
- Authentication (login, sessions, argon2id, 2FA for owner/admin), users, roles, permissions, deny-by-default guards.
- Audit log, settings, document numbering, idempotency, attachments (basic).
- Units, categories with attribute definitions, brands, products (dual-unit support), warehouses.
- Parties: customers and suppliers with contacts.
- Chart of accounts (seeded), fiscal years and periods.
- **The two posting engines** (stock ledger, general ledger) with all DB integrity rules (D1–D17), even before documents use them.
- CSV import with dry run: products, customers, suppliers.
- App shell: sidebar, global search, design system components, loading/empty/error states.
- Backups: automated encrypted nightly dumps + WAL archiving to off-site storage, **set up before any real data is entered**.

**Dependencies:** Phase 0 decisions on units and products.
**Testing:** unit tests for unit conversions and money helpers; **integration tests against real PostgreSQL** proving every DB rule (unbalanced entry rejected, ledger update/delete rejected, duplicate movement rejected, locked period rejected); permission tests for every endpoint (automated "every route has a permission" test); a first restore test.
**Completion criteria:** owner can log in with 2FA; real products, customers and suppliers are imported and verified by the family; posting engines pass the integrity test suite; a backup has been restored successfully on another machine.

## Phase 2: Core trading and khata = MVP (8–11 weeks, XL)

**Features**
- **Sales billing screen** (cash/credit/partial/split payment), posting, invoice numbering, A4 + 80mm printing.
- Sales returns (credit notes) and invoice cancellation with reversal and approval.
- Customer receipts with optional allocation; customer khata view, statement print/PDF/CSV.
- Purchase bills (dual-unit quantities, freight on bill), purchase returns, supplier payments, supplier ledger.
- Cash and bank accounts, transfers between them.
- Stock on hand, product movement history, stock adjustments with approval.
- **Opening balances import** (customers, suppliers, stock, cash/bank) and opening entry.
- Basic dashboard (sales, receipts, payments, cash, receivables, payables, low stock, recent invoices).
- Core reports: daily sales, sales by product/customer, stock on hand, stock valuation, customer/supplier balances, daily cash, trial balance.
- Approvals inbox (cancellations, adjustments, over-limit discounts).
- Nightly integrity check job + alerts.
- *(If sales-tax registered)* FBR DI integration via PRAL/licensed integrator.

**Dependencies:** Phase 1 complete; opening balances prepared and agreed by the family; printer hardware.
**Testing:**
- Unit: totals, discount, tax, rounding, average cost, allocation rules.
- **Property-based tests** (fast-check): for any random sequence of purchases, sales, returns, cancellations and adjustments, (a) stock never goes negative, (b) stock balance = sum of movements, (c) inventory value = GL inventory balance, (d) trial balance balances, (e) each party's khata = its AR/AP lines.
- **Concurrency tests:** two parallel posts of the same draft → one posted; two parallel sales of the last unit → one succeeds; repeated idempotency key → one record.
- End-to-end (Playwright): cash sale, credit sale with partial payment, receive payment, return, cancel, purchase, supplier payment, print.
- **User acceptance testing (UAT)** with a written script of 30–50 real scenarios performed by the family on staging.
- **Parallel run:** 2–4 weeks of paper + IBMS, with a daily comparison of cash, sales and key khata balances.
**Completion criteria:** UAT script passes; the parallel run shows no unexplained differences for 10 consecutive business days; the owner signs off on go-live; backups and restore are verified; outage procedure (manual invoice book) explained to staff.

### 🎯 Milestone: Go-live

## Phase 3: Accounts, expenses and press machines (6–8 weeks, L)

**Features**
- Expenses with categories, attachments, machine tagging; owner drawings; employee advances (basic).
- Cheque register (PDC lifecycle, bounce handling) *(moves into Phase 2 if PDCs are common)*.
- Day close with denomination count and over/short.
- Press machines: machine register, rate cards (all pricing models), job board, time logs, job → service invoice, advances, maintenance log with parts from stock.
- Profit & loss and balance sheet; gross profit by product/customer; dashboard profit cards and charts.
- Landed cost allocation for freight paid separately.

**Dependencies:** Group 3 answers (machines); accountant review of P&L/balance sheet format.
**Testing:** unit tests for each pricing model and time calculation; integration tests for cheque bounce reversal, day close, maintenance stock usage; reconciliation test: P&L net profit = change in equity; E2E for a full machine job lifecycle.
**Completion criteria:** the accountant reconciles one full month's P&L and balance sheet against their own working; machine operators use the job board for 2 weeks; revenue per machine matches the ledger.

## Phase 4: Control and reporting (5–6 weeks, M–L)

**Features**
- Stock count sessions; transfers (if multiple locations); cutting/conversion (if confirmed).
- Ageing reports (receivables/payables), credit-limit blocking.
- Full report catalog with Excel export; dead-stock and fast/slow movers; machine utilization.
- Journal vouchers; period locking and year-end close.
- Audit log viewer; price history reports; in-app notifications (low stock, cheques due, approvals).
- Purchase orders and GRN (if needed).

**Testing:** report figures cross-checked against ledger queries in automated tests; stock count variance posting; period lock enforcement.
**Completion criteria:** a full physical stock count completed in the system; the owner uses the monthly control review (cancellations, adjustments, discounts, cash over/short); the year-end close procedure is rehearsed on staging.

## Phase 5: Productivity and customer reach (5–6 weeks, M)

**Features:** WhatsApp sharing of invoices/statements (click-to-chat + secure PDF links), payment reminders, quotations, delivery challans (if needed), barcode labels and scanning, customer price lists, parked invoices, Urdu translation (labels + Urdu product names + RTL), basic employee records.

**Testing:** link expiry/authorization tests; RTL visual review; scanner input tests.
**Completion criteria:** reminders sent for one full month; counter staff can switch to Urdu if they want.

## Phase 6+: Expansion (as the business requires)

Multi-branch, payroll, manufacturing (BOM, production orders, by-products/scrap, possibly the steel-sector tax regime), WhatsApp Business API automation, mobile app (same API), bank reconciliation, BI/analytics, customer portal.
Each of these starts with its own short requirements document like this one.

---

## Working practices for every phase

1. **Definition of done** for any feature: code reviewed (self-review checklist + AI review), tests written and passing, permissions declared, audit logging included, loading/empty/error states present, documented in the changelog, deployed to staging and checked by a family member.
2. **Releases:** small and frequent (weekly during active phases), deployed outside shop hours, with a database backup immediately before every release.
3. **Feedback loop:** a simple issue list (GitHub Issues) where the family reports problems with screenshots.
4. **Never test on production data.** Staging gets synthetic data.
