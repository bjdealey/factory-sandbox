# ADR 0002: Keep todos in the API's memory

## Status

Accepted (with the spec PR, Gate 1)

## Date

2026-12-17

## Context

The owner chose in the Define interview that todos need not survive a deploy or restart. The
template has no database: the repo has a `db:migrate` script but no database is provisioned for
this product. V1 must stay at about three issues, and the list is capped at 100 todos of at most
about 1 KB each (CONSTRAINTS.md), so the whole data set is under 100 KB.

## Decision

Store todos in a plain in-memory store inside the API process (`apps/api/src/todos.ts`,
[spec/interfaces.md](../../spec/interfaces.md) section 2). `createApp()` takes the store as an
option so each test gets a fresh one. The list starts empty on every process start.

## Alternatives Considered

### Railway Postgres

- Pros: todos survive deploys; the template's migration script and the release's migration
  check would get exercised.
- Cons: a new paid add-on, a migration, a database client dependency, connection handling in
  tests, and at least one more issue.
- Rejected for V1: the owner said losing todos on deploy is fine. It's the first item in "Out
  of scope" if the product grows.

### SQLite or a JSON file on a Railway volume

- Pros: survives restarts without a database service.
- Cons: needs a volume, which ties the service to one machine and complicates deploys and
  rollbacks; file locking and corruption on crash become our problem.
- Rejected: more moving parts than Postgres for less benefit.

### The browser's localStorage

- Pros: no server state at all.
- Cons: each visitor gets a separate list, and the API would barely be used, so the build would
  test less of the factory.
- Rejected in the interview.

## Consequences

- **Every deploy, restart, crash or rollback empties the list.** Staging empties on every merge
  into `develop`; production on every release. The page says so (SPEC S1).
- **Exactly one replica per environment.** A second replica would hold a different list and
  visitors would see todos flicker in and out. CONSTRAINTS.md records this.
- No locking is needed: Node runs one handler at a time, and the store's cap check and insert
  happen in one synchronous call, so two simultaneous adds can't both pass the cap.
- End-to-end tests against staging share the list with any visitor, so they add uniquely named
  todos and delete them afterwards. `@smoke` specs, which run against production, add nothing.
- Moving to Postgres later changes only the store's implementation behind `TodoStore` and adds
  persistence; the HTTP contract stays the same.
