# IBMS backend (API)

**Status (13 Dec 2026): first increment.** This is the real backend, with a real database. It covers:
- logins, roles and permissions;
- customers and their khata;
- daily bills recorded from the bill book;
- payments: full, partial, none, split across chosen bills, oldest-first, advances, reversal;
- an audit log.

**The frontend's record-book screens are connected to it** (dashboard, customers and khata, bills, payments, cash & bank accounts). The other modules still use sample data.

Stack, as in the [approved architecture](../architecture/01-system-architecture.md):
- one **NestJS** application (a modular monolith);
- one **PostgreSQL** database;
- **Drizzle** for queries and migrations, **Zod** for input checks;
- server-side sessions with **argon2id** passwords.

## Run it locally

You need Node 24 and PostgreSQL 17. On this Mac, a project-only PostgreSQL runs from Postgres.app's programs. It keeps its data in `backend/.local/pgdata`, listens on port 5433 on localhost only, and is separate from any other Postgres.app database.

Start the database:

```bash
/Applications/Postgres.app/Contents/Versions/17/bin/pg_ctl -D backend/.local/pgdata -l backend/.local/postgres.log start
```

Apply the migrations:

```bash
cd backend && npm run db:migrate
```

Create the Owner account, once. It asks for a username, a name and a password; the password is hidden and never stored as typed:

```bash
cd backend && npm run create-owner
```

Start the API on http://127.0.0.1:4000/api:

```bash
cd backend && npm run build && npm start
```

To try the app without touching `ibms_dev`, run the API against the disposable test database (wiped by every `npm test`); `.claude/launch.json` has this as `ibms-api-testdb`, and `ibms-api` for the dev database.

Run the tests. They rebuild the `ibms_test` database from the migrations each time:

```bash
cd backend && npm test
```

Stop the database:

```bash
/Applications/Postgres.app/Contents/Versions/17/bin/pg_ctl -D backend/.local/pgdata stop
```

`backend/.env` holds the local database URLs and a randomly generated local password. It is git-ignored and must never be committed. On a real server the same variables come from the deployment's secrets.

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | The database the API uses |
| `TEST_DATABASE_URL` | Must end in `_test`; it is wiped by `npm test` |
| `PORT` | API port (default 4000) |
| `FRONTEND_ORIGIN` | Optional. Allows the frontend's origin to call the API with cookies |

## Layout

```
backend/src/
  main.ts, app.ts, app.module.ts      start-up; one application
  platform/
    database/                          connection, Drizzle schema, migration runner
    iam/auth.ts                        login, sessions, permission guard (deny by default), create-owner
    platform-services.ts               audit log, gapless numbering, idempotency keys
    http/                              error format, exact money helpers
  modules/
    ledger/      posting engine (the only code that writes journal rows), money accounts
    parties/     customers, opening balances, khata
    sales/       bills
    payments/    payments, allocations, reversal
database/migrations/                   SQL migrations (generated, then reviewed by hand)
```

## API (all under `/api`; JSON only)

| Method and path | Permission | What it does |
|---|---|---|
| `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | anyone / logged in | Session cookie login; `me` returns roles and permissions |
| `GET /customers?q=&balance=owes\|advance\|clear` | customers.view | Search by name, business, code, city or phone, with balances |
| `POST /customers`, `PATCH /customers/:id` | customers.manage | Add / edit. Warns on a duplicate phone; edits use a version number to avoid overwriting someone else's change |
| `POST /customers/:id/opening-balance` | customers.opening_balance | Balance brought forward from the paper khata, once per customer |
| `GET /customers/:id/khata` | customers.view | Opening, billed, received, balance, open bills, and every entry with a running balance |
| `GET /bills?q=&customerId=&from=&to=&status=PAID\|PARTIAL\|PENDING\|CANCELLED` | bills.view | Bill register |
| `POST /bills` (header `Idempotency-Key`) | bills.create | Record a bill: free-text lines (qty × rate or a lump sum), discount, charges, bill-book number, money paid now |
| `GET /bills/:id` | bills.view | Bill with lines, paid, pending and the payments against it |
| `POST /bills/:id/edit` | bills.edit | Correct a saved bill: `revision` (the version you saw), date, book no., lines, discount, charges, notes, `reason`. History kept |
| `POST /bills/:id/cancel` | bills.cancel | Cancel with a reason (only when no payment is allocated) |
| `GET /products` | products.view | The shop's item list with today's rates (`?q=` search, `?all=true` includes hidden) |
| `POST /products`, `PATCH /products/:id` | products.manage | Add an item; change name, size, unit, rate, or hide it (`version` required on change) |
| `GET /payments`, `GET /payments/:id` | payments.view | Payments received |
| `POST /payments` (header `Idempotency-Key`) | payments.create | Record a payment. Allocations: `"auto"` (oldest bills first, the default), a list of `{billId, amount}`, or `"none"` (keep as advance) |
| `POST /payments/:id/allocations` | payments.create | Apply an advance to bills later |
| `POST /payments/:id/reverse` | payments.reverse | Reverse a payment entered by mistake |
| `GET /accounts/money`, `POST /accounts/money` | accounts.view / manage | Cash, bank and wallet accounts with balances; add the shop's real bank accounts and wallets |
| `GET /reports/dashboard` | accounts.view | Billed / revenue / received for today, month, year and all records; 12 months; receivables; who owes most; latest bills. All from the journal |
| `GET /health` | public | Database reachable |

Amounts are sent and returned as decimal strings (`"40000.00"`) so no rounding happens in transit.

## Financial rules this code guarantees

The application checks every rule below, and PostgreSQL enforces them again in `database/migrations/0001_integrity_rules.sql`.

- **A saved bill can be corrected, but never without a trace** (since 13 Dec 2026, owner's request). An edit needs a reason. The old version is kept in `sales_invoice_revisions` (append-only), the old lines stay under their revision number, and the ledger takes the old amount out and posts the corrected one. The customer can't be changed, and the total can't drop below what is already paid on the bill. The database checks all of this (`0004_bill_revisions.sql`).
- **Every payment is its own record.** "Paid" on a bill is the sum of the payments allocated to it, and "pending" is total − paid. Nothing is overwritten.
- **A bill can't be over-paid**, a payment can't be allocated beyond its amount, and payments and bills of different customers can't be linked.
- **Each customer's balance comes from the journal (double-entry).** The khata is a view of it, so it can't disagree with the books. Every journal entry must balance.
- **Ledger rows, payment lines, allocations and the audit log can never be edited or deleted.**
  - Saved bills can only be edited as above or move to *cancelled*; payments can only move to *reversed*.
  - A bill with live payments can't be cancelled.
- **The same request can't be saved twice.**
  - Every bill and payment carries a one-time key.
  - Two people paying the same bill at the same moment are applied one after the other.
  - A same-day, same-amount payment for the same customer needs confirmation.
  - A bill-book number can't be entered twice.
- **Cash stays separate from other money.** Cash goes only to the cash account. Bank transfers, cheques, Raast and cards go only to bank accounts; JazzCash and EasyPaisa go to a wallet or bank account.
- **Walk-in bills must be fully paid**, because a walk-in customer has no khata.

## Decisions taken with a default (change them if the owner decides otherwise)

| Open item (plan doc §7) | Default implemented |
|---|---|
| D1: do daily bills affect stock and profit? | **No.** Records only. A line may be picked from the item list (`products`, seeded from the shop website's names and sizes, no prices) or typed freely; stock is not tracked |
| D2: a payment that doesn't name a bill | Clears the **oldest bills first**. Staff can also choose bills, or keep it as an advance |
| D3: correcting a saved bill | **Edit with a reason, history kept** (owner asked for editing, 13 Dec 2026). Owner and Admin may edit; cancelling stays Owner only |
| Who may cancel / reverse | **Owner only** (security plan). Admin and accountant can't; counter staff can record bills and payments |

## Not built yet

- Daily Cash Register and closing.
- Large Orders register.
- Photo and scan uploads (the `attachments` table exists).
- Bill-book printing on the real pages: a preview on the shop's bill design exists (`/bills/:id/print`), but positions are estimates until a blank page is measured.
- User management screens. Only the owner bootstrap command exists so far.
- Locked accounting periods, nightly integrity checks, backups, and Docker deployment files.
