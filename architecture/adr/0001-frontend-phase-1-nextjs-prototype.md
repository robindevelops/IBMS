# ADR 0001: Frontend Phase 1 is a Next.js prototype with sample data

**Status:** Accepted for Frontend Phase 1 (December 2026). To be reviewed before backend work starts.
**Supersedes:** nothing. Amends the frontend parts of [01-system-architecture.md](../01-system-architecture.md), sections 3 and 4, for this phase only.

## Context

The approved architecture document planned the frontend as a **React + Vite single-page app** that talks to a NestJS API through **TanStack Query**, with forms validated by Zod schemas shared with the backend through `packages/shared`.

The Frontend Phase 1 brief asked for something different:

- Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui, Lucide icons, Recharts, React Hook Form + Zod.
- Every module built with its subpages and working interactions.
- **No backend and no database yet.** All data comes from a centralized mock-data layer of fictional records.

These two documents disagree on the framework and on how data reaches the screen. This record explains what was built and why, so the architecture is not changed silently.

## Decision

1. **Framework: Next.js 16 App Router**, because the Phase 1 brief named it explicitly.
   - Pages under `src/app/(app)/` are thin server components. Each renders one client view from `src/features/<module>/`.
   - Pages are statically pre-rendered (`next build` generates 86 static pages). There are no API routes, server actions or server-side data access.
   - The app therefore behaves like a single-page app. It could be exported statically or moved to Vite later: the feature code doesn't depend on Next-only server features, apart from `next/link`, `next/navigation` and page metadata.
2. **Data: an in-memory store instead of TanStack Query.**
   - `src/lib/data/store.tsx` holds the state in React context (`useData()` returns `{ state, derived, actions }`).
   - The seed comes from `src/lib/mock/` and is fictional and deterministic.
   - Changes live only in the browser tab and are lost on reload.
3. **Balances are derived, never stored.** This follows rule 2 of the blueprint.
   - Stock on hand, customer and supplier balances, cash and bank balances and the general journal are all calculated from documents (`src/lib/domain/`).
   - The same derivations are the specification for the backend's posting engines.
4. **Corrections are reversals.** This follows rule 1.
   - Cancelling an invoice keeps the original, marks it cancelled and posts reversing stock and journal effects.
   - The prototype never deletes a financial document.
5. **Zod schemas live next to each form.** There is no `packages/shared` yet, because there is no backend to share them with.

## What stays as approved

The backend, database, security and hosting decisions in the architecture, database and security documents are **unchanged**:
- NestJS modular monolith, PostgreSQL, Docker and Caddy.
- Server-side permissions, idempotency keys and database transactions.

The prototype doesn't implement any of these. Where the UI depends on them, it labels the action as a future backend feature.

## Consequences

- **Permissions are not enforced.** The roles and permission matrix can be edited, but the app always runs as "Owner (demo)". Under rule 5 the server must enforce permissions; nothing in this frontend is a security control.
- **No persistence or concurrency.** Double-submit protection, document-number locking and multi-user behaviour are not exercised.
- **Before the backend phase,** decide whether to keep Next.js (for example as a static export served by Caddy) or move the feature folders to Vite. The feature folders, components and domain functions are meant to carry over either way. Only the page wrappers and the store would change: the store would be replaced by API calls, possibly through TanStack Query as originally planned.
- Section 3 of the architecture document still lists i18n through `t('...')`, 80 mm thermal print views and Zod schemas shared with the server. **None of these are in Phase 1.** See [documentation/07-frontend-phase-1-status.md](../../documentation/07-frontend-phase-1-status.md).
