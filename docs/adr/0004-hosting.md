# ADR 0004: Host on Railway as one service per environment

## Status

Accepted (with the spec PR, Gate 1)

## Date

2026-12-17

## Context

This repo's hosting is already set up and proven: releases v0.0.1 to v0.0.3 went out through
it, and a rollback was drilled. Staging deploys from `develop` through Railway's GitHub trigger;
production deploys from `main` only through `release.yml` (`railway up --service app
--environment production`), after the owner merges a release PR (Gate 2), with a smoke check
and an automatic rollback to the previous release. Sentry receives errors and releases from
both apps. Tagged Todos keeps its data in process memory (ADR 0002).

## Decision

Keep the existing hosting unchanged:

- One Railway service, `app`, in each of `staging` and `production`. It runs
  `node apps/api/src/index.ts`, which serves `/healthz`, `/api/*` and the built page from
  `apps/web/dist`, all on one origin.
- **One replica per environment**, required by the in-memory store.
- Staging follows `develop`; production follows release tags from `main`.
- Sentry for errors in both apps; no other monitoring service.

## Alternatives Considered

### Separate web (static) and API services

- Pros: the page could sit on a CDN; the API scales on its own.
- Cons: two services to deploy and smoke-check, CORS between origins, and a second URL per
  environment.
- Rejected: one origin is simpler and the page is tiny.

### A serverless platform (Vercel, Cloudflare Workers)

- Rejected: in-memory state doesn't survive between serverless invocations, and the release
  pipeline is built for Railway.

## Consequences

- A deploy replaces the single process, so the list empties on every staging merge and every
  release, and briefly during a rollback (ADR 0002).
- The release smoke check (`scripts/smoke-web.mjs`) checks the page title, so changing the
  title to "Tagged Todos" means updating `apps/web/index.html` and the `@smoke` spec together.
- `@smoke` specs run against production after each release, so they must not add or change
  todos.
- Scaling past one replica, or adding a database, needs a new ADR.
