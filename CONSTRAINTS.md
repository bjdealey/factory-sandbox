# Constraints: Tagged Todos

Filled in during Define (`constraint-driven-development`) on 17 December 2026, for V1 of
[spec/SPEC.md](spec/SPEC.md). Every change must respect these. A change that can't is blocked
and explained, not worked around. This file changes only through a spec PR (Gate 1); a Build PR
that touches it is blocked by the factory's constraint check.

The owner gave no numbers in the interview, so every number below is the skill's default or
today's measured value, with the reason next to it.

## Platform

- Node.js 22.18 or later, TypeScript strict, pnpm workspaces.
- One Railway service and **one replica** per environment. The todo store lives in process
  memory (ADR 0002), so a second replica would split the list. Scaling out needs a database
  first.
- No new runtime dependencies in V1 (dev dependencies for tests and checks are fine).

## Floor (always enforced)

Checked on every Build PR by the factory's constraint check (review panel), and by review.

- No new suppression comments: `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck`,
  `eslint-disable`.
- No unimplemented stubs: `throw new Error('not implemented')`, empty `catch {}`, a `TODO`
  where the implementation should be.
- No skipped, focused or deleted tests (`.skip`, `.only`, `.todo`, `test.fixme`) and no test
  without an assertion.
- No secrets in the repo; only `.env.example` is committed.
- No edits to `spec/`, `CONSTRAINTS.md`, `.claude/`, `.factory/hooks/` or
  `.github/workflows/release*.yml` from a Build PR.
- No threshold in this file or in a config is lowered to make a change pass.

## Product limits

These are part of the behaviour (SPEC S2) and are enforced by the API, with tests at each edge.
They bound memory on a public URL anyone can write to.

| Limit             | Value                                                       | Why                                             |
| ----------------- | ----------------------------------------------------------- | ----------------------------------------------- |
| Todos in the list | at most 100; the 101st gets 409                             | Bounds memory; plenty for a demo                |
| Todo text         | 1–200 characters after trimming                             | One line of text; stops megabyte todos          |
| Tags per todo     | 0–5                                                         | Enough to show tags; keeps the filter bar short |
| Tag               | 1–20 characters, `[a-z0-9-]`, starts with a letter or digit | Safe to show as a button and compare exactly    |
| Request body      | at most 4 KB; larger gets 413                               | Largest valid todo is well under 1 KB           |

Worst case the store holds about 100 × 1 KB = 100 KB.

## Enforced with numbers

| Dimension       | Rule                                                                                                 | Checked by                                                                                         | Runs at                         |
| --------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------- |
| Types           | Zero type errors                                                                                     | `pnpm typecheck`                                                                                   | quality gate (task end), CI     |
| Lint and format | Zero ESLint errors; Prettier clean                                                                   | `pnpm lint`                                                                                        | quality gate, CI                |
| Tests           | Every test passes; every change has tests                                                            | `pnpm test` (`pnpm factory:check` runs those affected)                                             | quality gate, CI                |
| Coverage        | Line coverage ≥ 80% over `apps/*/src` and `packages/*/src` (entry points and Sentry wiring excluded) | `pnpm test`, whose script is `vitest run --coverage`; thresholds in `vitest.config.ts` (see below) | CI                              |
| End to end      | The full Playwright suite passes against staging, and leaves no todo carrying its run tag behind     | `E2E_BASE_URL=<staging> pnpm e2e`                                                                  | Verify (`e2e` check)            |
| Secrets         | No secret pushed                                                                                     | GitHub secret scanning with push protection (on for this repo)                                     | every push                      |
| Dependencies    | Nothing at high or critical in production dependencies                                               | `pnpm audit --prod`                                                                                | Verify (`security-performance`) |
| Page load       | LCP ≤ 2500 ms on the home page                                                                       | Verify's browser sweep against staging                                                             | Verify (`browser-sweep`)        |
| Console         | No console errors or failed requests on the home page                                                | Verify's browser sweep against staging                                                             | Verify (`browser-sweep`)        |
| Bundle          | Main JS ≤ 120 KB gzipped                                                                             | `pnpm build`, then gzip size of `apps/web/dist/assets/*.js`                                        | Verify (`security-performance`) |
| Errors reported | API and web errors reach Sentry with a readable stack; no internal detail in any response            | Verify's observability check; API tests for 500 bodies                                             | CI, Verify (`observability`)    |

Reasons for the numbers:

- **Coverage 80%:** the skill's default. High enough that every feature needs a test, low enough
  to allow a config line. The toy's code is small, so this is reachable from the first task.
  Coverage is switched on **only** by the root `test` script (`vitest run --coverage`), never by
  `coverage.enabled` in `vitest.config.ts`: `pnpm factory:check` runs a partial
  `vitest run --changed`, and measuring that would count untested files as 0% and fail every
  task for reasons unrelated to the change. The first issue that needs it adds
  `@vitest/coverage-v8` (dev dependency).
- **LCP 2500 ms:** the Core Web Vitals "good" threshold, the skill's default.
- **Bundle 120 KB gzipped:** measured today at 99 KB (React, React DOM and Sentry). The todo
  page should add a few KB; 120 KB leaves room for that and fails a new UI library.
- **High or critical:** the skill's default; below that is mostly noise.

## Security and privacy

- The API validates every request with the shared rules in `packages/shared`; the page's own
  checks are only for quick feedback.
- Todo text and tags are rendered as text, never as HTML (no `dangerouslySetInnerHTML`).
- Error responses are JSON `{ error, message }` with a fixed message; stack traces and
  internal details go to Sentry only.
- No accounts, cookies, analytics or personal data. Todos are public to anyone with the URL, and
  the page says so (SPEC S1).
- No CORS headers: the page and the API share one origin.

## Accessibility

- Every control has a visible label or an accessible name: the text and tags inputs, each
  todo's checkbox ("Mark <text> done") and Delete button ("Delete <text>"), and each tag
  button. Component tests find them by role and name, so a missing name fails a test.
- Everything works with the keyboard alone: Tab to reach, Enter or Space to act.
- The pressed filter tag sets `aria-pressed="true"`; errors use `role="alert"`.

## Cost

- No new paid service: no database add-on, one Railway service per environment, Sentry's free
  plan.
- Claude usage for the build is estimated by the factory's budget step and shown in the spec PR.

## Measured, not yet enforced

| Metric                     | Today                  | Direction                                                 |
| -------------------------- | ---------------------- | --------------------------------------------------------- |
| `/api/todos` response time | not measured yet       | Verify records it on staging; expected well under 100 ms  |
| Axe violations             | not measured (no tool) | Deferred: add `@axe-core/playwright` when there's more UI |

## Exceptions

None.
