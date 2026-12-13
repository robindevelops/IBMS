# Ittehad Business Management System (IBMS)

**Owner:** Ittehad Iron & Hardware Store
**Status (7 December 2026):** Blueprint documents complete. **Frontend Phase 1 is built as a prototype with fictional sample data**: every module's screens work in the browser, but there is no backend, database, login or persistence yet. See [documentation/07-frontend-phase-1-status.md](documentation/07-frontend-phase-1-status.md) for exactly what works, what is demo-only and what is not built.

## What this repository contains right now

The blueprint is split into documents that follow the order of the first assignment (Tasks 1–10), followed by the Frontend Phase 1 documents. Read them in this order:

| # | Document | Assignment task | What it answers |
|---|----------|-----------------|-----------------|
| 1 | [research/01-business-analysis.md](research/01-business-analysis.md) | Task 1 | What we know, what we don't, what we must not assume |
| 2 | [research/02-open-questions.md](research/02-open-questions.md) | Task 1 | Questions for the family, in small groups, in priority order |
| 3 | [documentation/01-functional-requirements.md](documentation/01-functional-requirements.md) | Task 2 | Every requirement, labeled Essential, Important or Future |
| 4 | [documentation/02-business-workflows.md](documentation/02-business-workflows.md) | Task 3 | Each real-world workflow and its exact effect on stock and accounts |
| 5 | [research/03-fbr-and-tax-research.md](research/03-fbr-and-tax-research.md) | Part 8 | What FBR currently requires, what is verified and what is not |
| 6 | [research/04-technology-evaluation.md](research/04-technology-evaluation.md) | Task 4 | The proposed stack, critically evaluated, and the recommended stack |
| 7 | [architecture/01-system-architecture.md](architecture/01-system-architecture.md) | Task 5 | The modular monolith, hosting, backups, integrations |
| 8 | [database/01-database-design.md](database/01-database-design.md) | Task 6 | Tables, relationships, constraints, ER diagrams, balance rules |
| 9 | [documentation/03-ui-ux-plan.md](documentation/03-ui-ux-plan.md) | Task 7 | Pages, navigation, the billing screen, design system |
| 10 | [documentation/04-security-plan.md](documentation/04-security-plan.md) | Task 8 | Authentication, roles, approvals, backups, hardening |
| 11 | [documentation/05-development-roadmap.md](documentation/05-development-roadmap.md) | Task 9 | Phases, milestones, completion criteria |
| 12 | [documentation/06-risk-assessment.md](documentation/06-risk-assessment.md) | Task 10 | What can go wrong and how each risk is prevented |
| 13 | [architecture/adr/0001-frontend-phase-1-nextjs-prototype.md](architecture/adr/0001-frontend-phase-1-nextjs-prototype.md) | Frontend Phase 1 | Why the frontend uses Next.js and an in-memory store, and what that changes |
| 14 | [documentation/07-frontend-phase-1-status.md](documentation/07-frontend-phase-1-status.md) | Frontend Phase 1 | Pages built, demo vs not implemented, test results, known issues, next phase |
| 15 | [frontend/README.md](frontend/README.md) | Frontend Phase 1 | How to run, check and extend the frontend |
| 16 | [documentation/08-shop-workflows-assessment-and-plan.md](documentation/08-shop-workflows-assessment-and-plan.md) | Shop workflows | Daily bills on preprinted books, khata payments and photos, daily cash register, large orders: assessment, data plan, printing plan, materials needed |
| 17 | [backend/README.md](backend/README.md) | Backend | Real API and database (first increment), now used by the record-book screens: how to run, API list, financial rules, defaults taken |

## Folder layout

```
IBMS/
├── research/         business analysis, open questions, FBR/tax research, stack evaluation
├── documentation/    requirements, workflows, UI/UX, security, roadmap, risks
├── architecture/     system architecture; adr/ for decisions made during implementation
├── database/         database design and (later) migrations
├── frontend/         Next.js prototype with fictional sample data (Frontend Phase 1)
├── backend/          empty until implementation is approved
├── tests/            empty until implementation is approved (end-to-end and cross-module tests)
└── backups/          backup scripts and restore runbooks only; never real backup files
```

> `backups/` must never contain real database dumps. Real backups contain the whole business and live encrypted off the server (see the security plan). When this becomes a git repository, `backups/*` except scripts will be in `.gitignore`.

## The five rules the whole design rests on

1. **Nothing financial is ever deleted or overwritten.** A posted invoice, payment or stock movement is corrected by a new, linked reversing record, never by editing or deleting the original.
2. **Balances are calculated from transactions.** A customer's khata balance, a supplier's balance, a cash account and stock on hand are each the sum of an immutable ledger. Any stored "current balance" is only a cache that is checked against its ledger.
3. **Every business action is one database transaction.** A sale writes the invoice, the stock movement and the journal entry together, or writes nothing.
4. **The same request can't be applied twice.** Every create/post action carries an idempotency key, so a double-click or a network retry can't create a second sale or payment.
5. **The server decides who may do what.** Permissions are checked on the server for every request; the user interface only hides what the server would refuse anyway.
