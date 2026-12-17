# ADR 0001: Keep the template's stack, with one shared package

## Status

Accepted (with the spec PR, Gate 1)

## Date

2026-12-17

## Context

Tagged Todos V1 is a toy whose job is to exercise the factory end to end in about three issues
(see [spec/INTENT.md](../../spec/INTENT.md)). The repo already holds the factory's web template:
React 19 + Vite in `apps/web`, Hono on Node in `apps/api`, `packages/shared`, Vitest,
Playwright, ESLint and Prettier, with CI, release, Sentry and Railway already wired and proven
by three releases. The web page and the API must agree on the todo shape and on the validation
rules (text length, tag format, limits).

## Decision

Build on the template exactly as it is and add **no runtime dependencies**:

- `packages/shared` holds the `Todo` types, the `LIMITS`, `normaliseTags` and the validators
  ([spec/interfaces.md](../../spec/interfaces.md) section 1). Both apps import them, so a rule
  is written once.
- The API uses Hono's built-in pieces only (routing, JSON, `bodyLimit`).
- The page uses React state and `fetch`; no router, state library, form library or UI kit. No
  stylesheet in V1: semantic HTML only (`<s>` for done todos), which keeps each issue's file
  count down.
- Shared types, limits and error messages (`ApiError`, `MESSAGES`) live in `packages/shared`,
  so neither app imports the other.
- Validation is hand-written TypeScript in `packages/shared`, not a schema library.

## Alternatives Considered

### Zod (or another schema library) for validation

- Pros: declarative schemas, typed parsing, good error details.
- Cons: a new runtime dependency in both bundles for two small objects; its messages would need
  mapping to the plain sentences the spec promises.
- Rejected: the rules fit in a few dozen lines and the messages are part of the contract.

### A data-fetching library (TanStack Query, SWR)

- Pros: caching, retries and refetching for free.
- Cons: more bundle (budget is 120 KB gzipped, 99 KB used) and more concepts for one list.
- Rejected: one list, four calls, no background refresh needed in V1.

### A UI component library

- Rejected: would likely break the bundle budget and isn't needed for one form and one list.

## Consequences

- The shared validators run in the browser for quick feedback and on the server as the
  authority, with identical messages.
- Anything V1 needs beyond the template has to be written by hand; that keeps issues small but
  means re-evaluating Zod or a query library if the product grows.
- The CI, release and Sentry set-up proven on this repo carries over unchanged.
