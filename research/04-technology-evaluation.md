# Task 4: Technology Evaluation

## 1. What the system really needs from its technology

Before judging tools, here are the requirements that matter most for Ittehad:

1. **Correctness of money and stock**: real database transactions, row locking, exact decimals, constraints in the database itself.
2. **A fast, keyboard-friendly billing screen**: an interactive app, not content pages.
3. **Maintainability by one developer for years**: boring, popular, well-documented tools. Few moving parts.
4. **Security**: a small attack surface; authentication and permissions that are easy to reason about.
5. **Low running cost**: one modest server, no per-user licensing.
6. **No SEO needs**: everything sits behind a login. Server-side rendering for search engines isn't required.
7. **Future clients**: a mobile app, the FBR integration worker and WhatsApp automation will all need the same business rules through an API.

## 2. Evaluation of the proposed stack

### PostgreSQL: **accept (strongly)**
- **What:** an open-source relational database, 30+ years old.
- **Why it fits:** ACID transactions, `NUMERIC` for exact money, foreign keys, `CHECK` constraints, deferred constraint triggers (e.g. "journal entry must balance"), row-level locking (`SELECT … FOR UPDATE`), partial unique indexes, excellent JSON support for flexible product attributes, and reliable backup tooling (`pg_dump`, WAL archiving).
- **Risks:** needs tuning and backups done properly. These are covered in the architecture.
- **Alternatives rejected:** MySQL (weaker constraint/DDL transaction support), MongoDB (wrong model for double-entry accounting), SQLite (excellent, but weaker for concurrent multi-user writes and remote access).

### TypeScript: **accept**
One language across frontend and backend. Validation schemas and types are shared, so an invoice shape is defined once. Large talent pool in Pakistan.

### React + Tailwind CSS + shadcn/ui: **accept**
- shadcn/ui copies components into our codebase instead of adding a dependency, which fits the "we own the code" goal.
- Tailwind keeps styling consistent and supports RTL (needed for Urdu) through logical properties (`ms-`, `me-`, `ps-`, `pe-`).
- **Add:** TanStack Table for data grids, React Hook Form + Zod for forms, and TanStack Query for server state.

### Recharts: **accept**
Enough for dashboard charts. Charts are a small part of this system.

### Next.js: **accept with conditions, but not recommended as the backend**

**Advantages**
- Very popular, one deployable unit, good developer experience, file-based routing.
- Server Components and Server Actions reduce the code needed for simple data pages.

**Disadvantages for *this* project**
- **Its main strengths (SEO, server rendering, edge caching) don't apply** to a login-only internal app.
- **Business logic tends to leak into UI files.** Server Actions make it very easy to write database code inside components. For an accounting system, posting rules must live in one tested service layer, not be scattered across pages.
- **Framework churn:** the routing model (pages → app router) and caching defaults have changed several times in recent major versions (Next.js 16 is the current major line, released October 2025). An ERP should outlive several framework fashions.
- **Security surface:** recent serious issues include a middleware authorization bypass (CVE-2025-29927, March 2025) and a critical remote-code-execution flaw in React Server Components (CVE-2025-55182, December 2025). Both were patched quickly, but both show that "auth in middleware" and server-component protocols add attack surface that a plain API doesn't have.
- **Future clients** (mobile app, FBR worker, integrations) need a clean HTTP API anyway. With Next.js we would end up building one regardless.

**Verdict:** Next.js is a reasonable choice for the **frontend**. A **separate backend** is justified here, because the business rules are the core asset and must be framework-independent and testable. Since the frontend then only talks to an API, a simpler **React + Vite single-page app** does the job with less complexity than Next.js.

## 3. Recommended stack

| Layer | Choice | Why (plain English) |
|---|---|---|
| Monorepo | **pnpm workspaces** | Frontend, backend and shared code in one repository; types shared |
| Frontend | **React + Vite + TypeScript** (SPA) | Fast, simple, no server-rendering complexity; builds to static files that Nginx serves |
| Routing / data | **TanStack Router + TanStack Query** | Type-safe routes; caching, retries and loading/error states handled consistently |
| UI | **Tailwind CSS + shadcn/ui + TanStack Table** | Owned components, consistent design system, powerful tables |
| Forms | **React Hook Form + Zod** | Fast forms (important for billing); the same Zod schemas validate on the server |
| Charts | **Recharts** | Simple and sufficient |
| i18n | **i18next** | Urdu later, including RTL |
| Backend | **NestJS (TypeScript) on the Fastify adapter** | Enforces a modular structure (each business module is a Nest module), dependency injection makes services testable, guards make permission checks uniform. It's the most widely used structured Node.js framework, so future developers will recognize it |
| DB access | **Drizzle ORM + hand-reviewed SQL migrations** | Close to SQL, so locking, constraints and reports are straightforward and the queries are visible. Type-safe. (Prisma is a valid alternative but hides SQL more and makes advanced Postgres features clumsier) |
| Database | **PostgreSQL** (current stable major) | See above |
| Money math | **decimal.js** on the server; `NUMERIC` in the DB | Never use JavaScript `number` for money: `0.1 + 0.2 ≠ 0.3` |
| Background jobs | **pg-boss** (job queue stored in PostgreSQL) | Backups checks, PDF generation, FBR outbox, reminders, without adding Redis |
| Auth | Server-side sessions in PostgreSQL, httpOnly cookies, **argon2id** password hashing, TOTP 2FA | Simple, revocable, secure. No JWTs in localStorage |
| PDF | HTML templates → PDF with headless Chromium (Playwright) in the worker | One template system for screen, print and PDF |
| Printing at the counter | Browser print with print CSS (A4 and 80mm) | No drivers; works with any printer |
| Testing | **Vitest** (unit), **Testcontainers** (real Postgres integration tests), **fast-check** (property tests for ledger invariants), **Playwright** (end-to-end) | Financial logic is tested against a real database, not mocks |
| Deployment | **Docker Compose** on one Linux VPS; **Caddy** or Nginx as reverse proxy with automatic HTTPS | One command to deploy; Caddy renews TLS certificates automatically (Nginx + certbot is equally fine) |
| Monitoring | Uptime check (e.g. Uptime Kuma), structured logs, error tracking (self-hosted GlitchTip or Sentry's free tier) | Know about failures before the shop calls |
| Backups | `pg_dump` nightly + WAL archiving (via **pgBackRest** or **WAL-G**), encrypted, copied off-site | Point-in-time recovery |
| CI | GitHub Actions (private repo): lint, type-check, tests, build images | Nothing broken reaches the server |

### Why not microservices?
Microservices split one system into many separately deployed services. They solve problems of large teams and independent scaling, and Ittehad has neither. They would add network failures, distributed transactions (which make "sale + stock + ledger in one transaction" much harder), and much more operational work. A **modular monolith** is one deployable application, internally divided into strict modules. It gives the clean structure without those costs, and a module can still be extracted later if there is ever a real reason.

### If you strongly prefer Next.js
That is acceptable **only if**: (1) the backend is still the separate NestJS service, or (2) all business logic lives in a framework-independent `domain/` package and Next.js route handlers are thin wrappers, with no database access in components or Server Actions. Option (1) is cleaner.

## 4. Cost implications (estimates; verify current prices)

| Item | Estimated cost | Notes |
|---|---|---|
| Software licences | **Rs 0** | Everything above is open source |
| VPS (4 vCPU, 8 GB RAM, 80–160 GB SSD) | ~USD 10–40 / month | Providers such as Hetzner, DigitalOcean, Vultr, Contabo, or a Pakistani data centre. Prices changed in 2025–26, so check before buying. Paying in USD needs an internationally enabled card |
| Off-site backup storage | ~USD 1–6 / month | Object storage (Backblaze B2, Cloudflare R2, Wasabi) or a storage box |
| Domain | ~Rs 3,000–6,000 / year | e.g. `ibms.ittehad.pk` or a `.com` |
| Error tracking / uptime | Rs 0 (self-hosted or free tier) | |
| Backup internet (4G router/dongle) | One-time device + monthly package | Strongly recommended (see architecture) |
| UPS for router, PC and printer | One-time | Needed for load-shedding |
| WhatsApp Business API (later) | Per-conversation fees via a provider | Optional. Click-to-chat links are free |
| FBR integration | PRAL free; licensed integrators charge within FBR's limits | Only if sales-tax registered |
| **Biggest real cost** | **Developer time and ongoing maintenance** | Security patches, backups, bug fixes, new features, for years |

## 5. Long-term maintenance considerations

- **Upgrade cadence:** update dependencies monthly (security) and major versions once or twice a year. Pin versions and let Renovate or Dependabot open update PRs.
- **Bus factor:** if only one person understands the system, the business depends on that person. Mitigations: this documentation, architecture decision records, tests, and conventional, well-known tools.
- **Database migrations** are versioned in git and applied automatically, in order, on deploy. Never edit a production database by hand.
- **Choose boring technology:** every tool above is mainstream and has been around for years. Avoid adding anything new without a written reason (an architecture decision record).
