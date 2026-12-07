# Task 5: System Architecture

## 1. The big picture

IBMS is a **modular monolith**: one backend application, internally divided into business modules with strict boundaries, one PostgreSQL database, and one single-page web frontend. Everything runs in Docker containers on one Linux server.

```mermaid
flowchart LR
    subgraph Shop["Ittehad shop / owner's phone"]
        B1[Counter PC browser]
        B2[Office PC browser]
        B3[Owner phone browser]
        P1[A4 / 80mm printer]
    end

    subgraph VPS["Linux VPS (Docker Compose)"]
        RP[Caddy / Nginx<br/>HTTPS, rate limits,<br/>serves SPA files]
        API[IBMS API<br/>NestJS modular monolith]
        WK[IBMS Worker<br/>same codebase, jobs only:<br/>PDFs, FBR outbox, reminders,<br/>integrity checks]
        DB[(PostgreSQL)]
        FS[(Attachment storage<br/>local volume)]
    end

    subgraph OffSite["Off-site"]
        BK[(Encrypted backups<br/>object storage)]
        MON[Uptime + error monitoring]
    end

    EXT1[FBR via licensed integrator / PRAL<br/>if applicable]
    EXT2[WhatsApp / SMS provider<br/>later]

    B1 & B2 & B3 -->|HTTPS| RP
    B1 --> P1
    RP --> API
    API --> DB
    WK --> DB
    API --> FS
    WK --> FS
    DB -->|WAL + nightly dumps| BK
    FS -->|nightly sync| BK
    WK --> EXT1
    WK --> EXT2
    MON -.-> RP
```

**What each part does:**
- **Browser SPA:** the screens. It holds no business rules except instant validation for usability. The server re-validates everything.
- **Reverse proxy (Caddy/Nginx):** the only thing exposed to the internet. Terminates HTTPS, serves the static frontend, forwards `/api` to the backend, and applies rate limits.
- **API:** all business logic, permission checks and database writes.
- **Worker:** the same codebase started in "worker mode". It runs slow or external tasks (PDFs, FBR submission, reminders, nightly integrity checks) from a job queue stored in PostgreSQL, so the billing screen never waits on them.
- **PostgreSQL:** the single source of truth.

## 2. Backend structure

### 2.1 Modules and dependency direction

```mermaid
flowchart TB
    subgraph Core["Core / platform (no business knowledge)"]
        IAM[identity & access<br/>users, roles, sessions, permissions]
        AUD[audit]
        SET[settings & numbering]
        ATT[attachments]
        JOB[jobs / outbox]
    end
    subgraph Master["Master data"]
        PARTY[parties<br/>customers, suppliers]
        CAT[catalog<br/>products, units, categories, prices]
        WH[warehouses]
        MAC[machines]
    end
    subgraph Engines["Posting engines (the heart)"]
        STK[stock ledger engine]
        GL[general ledger engine]
    end
    subgraph Docs["Business documents"]
        SAL[sales]
        PUR[purchasing]
        PAY[payments & cheques]
        EXP[expenses]
        ADJ[stock adjustments & counts]
        JOBS[machine jobs]
    end
    subgraph Read["Read side"]
        RPT[reports & dashboard]
    end

    Docs --> Engines
    Docs --> Master
    Engines --> Master
    Docs --> Core
    Engines --> Core
    Master --> Core
    RPT -.read only.-> DB[(DB)]
```

**Rules:**
1. **Only the two posting engines write ledger rows.** Sales, purchasing, payments, expenses and machine jobs never insert into `stock_movements` or `journal_lines` directly. They call `StockLedger.post(...)` and `GeneralLedger.post(...)`. The validation (balanced entries, non-negative stock, locked periods, immutability) therefore lives in exactly one place each.
2. Modules talk to each other through their public service interface, never through each other's tables. This is enforced with lint rules (e.g. `eslint-plugin-boundaries`).
3. Reports read directly from the database (SQL views) for speed, and never write.

### 2.2 Layers inside each module

| Layer | Responsibility | Example (sales) |
|---|---|---|
| **Controller** | HTTP in/out, parse and validate input with Zod, call the permission guard | `POST /api/sales-invoices/:id/post` |
| **Application service (use case)** | Orchestrates one business action inside one DB transaction | `PostSalesInvoice` |
| **Domain logic** | Pure functions and rules with no database access: totals, tax, discounts, state transitions | `calculateInvoiceTotals()`, `canCancel(invoice)` |
| **Repository** | SQL via Drizzle; row locks | `lockInvoiceForUpdate(id)` |

Domain logic is pure, so the most important rules (totals, rounding, tax, average cost) can be unit-tested in milliseconds without a database.

### 2.3 Anatomy of "Post a sales invoice"

```mermaid
sequenceDiagram
    participant UI as Billing screen
    participant API as SalesController
    participant UC as PostSalesInvoice
    participant STK as StockLedger
    participant GL as GeneralLedger
    participant DB as PostgreSQL

    UI->>API: POST /sales-invoices/{id}/post (Idempotency-Key: uuid)
    API->>API: auth session + permission "sales.post"
    API->>UC: execute(id, key, user)
    UC->>DB: BEGIN
    UC->>DB: insert idempotency_keys (unique) — if exists, return stored result
    UC->>DB: SELECT invoice FOR UPDATE (must be DRAFT)
    UC->>DB: SELECT stock_balances FOR UPDATE (products sorted by id)
    UC->>UC: validate stock, prices, discounts, credit limit, period open
    UC->>DB: next number from document_series FOR UPDATE
    UC->>STK: post movements (qty, kg, cost = current avg)
    STK->>DB: insert stock_movements, update stock_balances
    UC->>GL: post entry (AR/Sales, COGS/Inventory)
    GL->>DB: insert journal_entry + lines (balanced check)
    UC->>DB: update invoice status=POSTED, number, posted_at
    UC->>DB: insert audit_log, outbox rows (PDF, FBR if enabled)
    UC->>DB: COMMIT
    API-->>UI: 200 {invoice number, totals}
```

If anything fails, the whole transaction rolls back: no number is used, no stock moves, no journal is written.

### 2.4 Concurrency rules (preventing double deductions and races)
- **Row locks** on the stock balance rows being changed (`SELECT … FOR UPDATE`), always taken in a fixed order (by product id, then warehouse id) to prevent deadlocks.
- **Status guard:** posting is `UPDATE … SET status='POSTED' WHERE id=$1 AND status='DRAFT'`. If 0 rows change, someone else already posted it, so abort.
- **Idempotency keys:** the client generates a UUID when the form opens. The server stores it with a unique constraint and the response, and a retry returns the same response.
- **Gapless numbering:** a `document_series` row per series/year, locked and incremented in the same transaction. A database `SEQUENCE` would leave gaps on rollback, and auditors (and FBR) dislike gaps.
- **Isolation level:** READ COMMITTED plus explicit locks for posting. SERIALIZABLE with retry only where we can't lock precisely.

## 3. Frontend structure

> **Implementation note (Dec 2026):** Frontend Phase 1 was built with **Next.js (App Router)** and an in-memory store of fictional data instead of React + Vite + TanStack Query, because the Phase 1 brief asked for Next.js and for no backend yet. The plan below still describes the target once the backend exists. See [ADR 0001](adr/0001-frontend-phase-1-nextjs-prototype.md).

- **Feature folders** that mirror backend modules (`features/sales`, `features/inventory`, …), with a shared `components/ui` design system (shadcn/ui).
- **TanStack Query** for all server data, with consistent loading/error/empty states via shared wrappers.
- **Forms** use the Zod schemas from the shared package, the same ones the backend uses.
- **Permissions in the UI** come from `/api/me` and only hide what the user can't use. The server always enforces.
- **Print views** are dedicated routes with print CSS (A4 and 80mm).
- **i18n:** every string goes through `t('...')`. Layout uses logical CSS properties for future RTL Urdu.

## 4. Planned code layout (for implementation, not yet created)

```
IBMS/
├── frontend/                 React + Vite SPA
│   └── src/{app, features/*, components/ui, lib, i18n}
├── backend/                  NestJS
│   └── src/
│       ├── platform/         iam, audit, settings, numbering, attachments, jobs
│       ├── modules/          parties, catalog, warehouses, stock, ledger,
│       │                     sales, purchasing, payments, expenses, machines, reports
│       ├── worker.ts         job runner entry point
│       └── main.ts           API entry point
├── packages/shared/          Zod schemas, enums, permission names, money helpers
├── database/                 migrations, seed data (chart of accounts, units, roles), views
├── tests/                    end-to-end (Playwright) and cross-module scenario tests
├── backups/                  backup/restore scripts and runbooks (no data)
└── deploy/                   docker-compose.yml, Caddyfile, env templates
```

## 5. Authentication and authorization (summary; details in the security plan)

- Username + password (argon2id), with optional/mandatory TOTP 2FA for owner and admin.
- Server-side sessions (random 256-bit ID in an httpOnly, Secure, SameSite=Lax cookie). Session rows in PostgreSQL allow "log out everywhere" and session lists.
- **RBAC:** permissions are fine-grained strings (`sales.create`, `sales.post`, `sales.cancel`, `reports.profit`, …). Roles are bundles of permissions. A NestJS guard checks the permission declared on every endpoint, and endpoints with no declared permission are refused by default.
- **Limits** per role/user: max discount %, max stock-adjustment value, and whether backdating is allowed.

## 6. Hosting decision: cloud VPS vs a server in the shop

This depends on **Question 1.5 (internet/power reliability)**. It's the most important infrastructure decision.

| | Cloud VPS | Local server in the shop | Hybrid |
|---|---|---|---|
| Works when shop internet is down | ❌ | ✅ (inside the shop) | ✅ |
| Works during load-shedding | Only with UPS for router + PCs | Needs UPS for the server too | Same as local |
| Owner can check from home | ✅ | Needs a secure tunnel (Tailscale / Cloudflare Tunnel) | ✅ |
| Hardware theft/fire risk | Low | **High**: data loss without off-site backups | Medium |
| Maintenance | Provider handles hardware | Family handles hardware | Most complex |
| Cost | Monthly fee | One-time mini PC + UPS | Both |

**Recommendation:**
- **Default: cloud VPS** plus **dual internet** (main connection + 4G router with automatic failover) plus a **UPS** for router, counter PC and printer. This gives the fewest moving parts and the best data safety.
- **If internet outages are frequent and long:** a **local server** (a quality mini PC on a UPS) running the identical Docker stack, reachable remotely through Tailscale, with encrypted off-site backups every hour.
- **Not recommended for version 1: offline-first sync.** Two copies of the database accepting sales separately leads to conflicting invoice numbers, overselling and khata mismatches. It's a hard distributed-systems problem, and solving it would delay the whole project.
- **Outage procedure (either option):** a pre-printed, numbered manual invoice book. Manual invoices are entered later with their manual number and true date, with a "manual entry" flag and supervisor approval.

## 7. Environments

| Environment | Purpose | Data |
|---|---|---|
| Development | Developer laptop, Docker Compose | Synthetic test data only (clearly fake) |
| Staging | Same server or a small VPS; tested before every release | Synthetic data or an **anonymized** copy |
| Production | The real business | Real data; only deployments from CI; no manual DB edits |

Real business data is never used in development. Test data never enters production.

## 8. Backups and disaster recovery

**Targets:** lose at most **15 minutes** of data (RPO), and be back running within **4 hours** (RTO) even if the server is destroyed.

| Layer | How | Frequency | Kept |
|---|---|---|---|
| Continuous | PostgreSQL WAL archiving (pgBackRest or WAL-G) → encrypted object storage | Continuous (every few minutes) | 14–30 days, enables point-in-time recovery |
| Full logical | `pg_dump` (custom format), encrypted with `age`/GPG, uploaded off-site | Nightly | 30 daily, 12 monthly, yearly forever |
| Attachments | `restic` (encrypted, deduplicated) to object storage | Nightly | Same policy |
| Second copy | Nightly dump also pulled to an encrypted drive/PC at the owner's home or office | Weekly at least | Rotating |
| Config | `docker-compose`, Caddy config, env templates in git; secrets in a password manager | On change | — |

**Restore testing is mandatory:** the worker restores last night's dump into a throwaway database automatically every week, and runs integrity checks (trial balance balances, stock ledger = balances, row counts). A full manual restore drill onto a fresh server runs every 3 months, following the runbook in `backups/`. **A backup that has never been restored isn't a backup.**

Backup encryption keys are stored **outside** the server (password manager plus a sealed paper copy with the owner). Losing the key means losing the backups.

## 9. Integrations

| Integration | Approach | When |
|---|---|---|
| FBR Digital Invoicing | Outbox table + worker → licensed integrator/PRAL API; store FBR invoice no. + QR on the invoice; retry with backoff; dashboard of failed submissions | Phase 2 if sales-tax registered, else later |
| WhatsApp | Phase 5a: `wa.me` click-to-chat link with message + secure, expiring PDF link. Phase 5b (optional): WhatsApp Business Cloud API via provider for automated reminders | Phase 5 |
| SMS | Local SMS gateway for reminders | Optional |
| Barcode scanner | USB HID scanner = keyboard input; no integration needed | Phase 5 |
| Bank feeds | Not available cheaply in Pakistan; manual reconciliation | Future |
| Accountant export | Trial balance / ledgers CSV/Excel | Phase 3 |

## 10. Observability

- **Health endpoint** checked every minute by an uptime monitor that alerts by WhatsApp/email/Telegram.
- **Structured JSON logs** (pino) with request IDs. Business identifiers are logged; passwords and session IDs never are.
- **Error tracking** with stack traces.
- **Nightly integrity job** with an alert on any mismatch:
  - every journal entry balances,
  - control account totals = sum of party sub-ledgers,
  - `stock_balances` = sum of `stock_movements`,
  - no posted document without its ledger rows,
  - document numbers have no gaps.
- **Disk space and backup freshness alerts**: "no successful backup in 26 hours" is a critical alert.

## 11. Scalability: how far this architecture goes

A single 4-vCPU server with PostgreSQL comfortably handles **thousands of invoices per day** and dozens of concurrent users, far beyond a single shop. Growth path, in order, only when measured need appears: add indexes and materialized views for reports → bigger server → separate database server → read replica for reports → branch-level partitioning. Multi-branch needs a `branch_id` dimension, not a new architecture, and the data model includes it from the start as nullable/defaulted.
