# Implementation Plan: Tagged Todos V1

Source spec: [spec/SPEC.md](../spec/SPEC.md), with [spec/interfaces.md](../spec/interfaces.md),
[CONSTRAINTS.md](../CONSTRAINTS.md) and [docs/adr/](../docs/adr/).

Tasks are tracked as GitHub Issues labelled `factory:task`, created from `.factory/plan.json` by
the factory's `create-issues.mjs`. The task list below is an ordered index of the plan's keys;
the start step replaces them with issue numbers once the issues exist.

## Overview

One shared todo list on the web. A visitor adds a todo with up to 5 tags, ticks it done or
undone, deletes it, and filters the list by one tag. Todos live in the API process's memory and
empty on every deploy. The template already builds, tests and deploys a hello-world, so the plan
starts from it and lands in four issues, each at most five files: the API and its shared rules
first, then the page in two slices, then the end-to-end proof, tab title and coverage gate.

## Architecture Decisions

- **The template's stack, no new runtime dependencies** (ADR 0001). Validation is hand-written
  in `packages/shared`; the API uses Hono's built-in `bodyLimit`; the page uses React state and
  `fetch`, semantic HTML and no stylesheet.
- **`packages/shared` is the only code both apps import.** Types, `LIMITS`, `MESSAGES`,
  `normaliseTags` and the validators are written once and used by the page for quick feedback
  and by the API as the authority.
- **In-memory store behind `TodoStore`** (ADR 0002), passed into `createApp()` so every test
  gets a fresh one; one replica per environment.
- **No sign-in; limits bound abuse** (ADR 0003): 50 todos, 200 characters, 5 tags of 20
  characters, 4 KB bodies. Todo text and tags are rendered as text only.
- **The page reloads the whole list after every add, tick or delete**, success or failure
  (SPEC "What shared means"); filtering happens in the page.
- **One Railway service per environment, unchanged** (ADR 0004). The tab title and the `@smoke`
  spec change in the same issue, since the release smoke check reads both.

## Task List

### Phase 1: API and shared rules

- [ ] #24: Serve the shared todo list from the API with the shared rules (high)

### Checkpoint: API

- [ ] `pnpm factory:check` passes; every endpoint's success and error case has a test
- [ ] The hello-world page still builds and deploys to staging; `/api/todos` answers there

### Phase 2: The page

- [ ] #25: Show the shared list on the page and add todos with tags (high)
- [ ] #26: Tick, delete and filter todos by one tag on the page (high)

### Checkpoint: Core flow

- [ ] `pnpm factory:check` passes; component tests cover S1–S5 with `fetch` stubbed
- [ ] On staging, a visitor can add, tick, filter and delete by hand

### Phase 3: End-to-end proof

- [ ] #27: Prove the Tagged Todos page end to end, with the tab title and
      coverage enforced (high)

### Checkpoint: Complete

- [ ] `pnpm test` (with coverage at or above 80%) and `pnpm e2e` pass; the e2e spec leaves no
      todo with its run tag behind
- [ ] Tab and heading read "Tagged Todos"; every SPEC success criterion is met
- [ ] Ready for Verify on staging and the release PR (Gate 2)

### Spec coverage

| Requirement                                       | Issue(s)                               |
| ------------------------------------------------- | -------------------------------------- |
| S1 heading, sharing line, list, empty, load error | #25 (heading via #24)                  |
| S1 tab title                                      | #27                                    |
| S2 add, tag normalising, rules, 50-todo cap       | #24, #25                               |
| S2 filter resets to All on add                    | #26                                    |
| S3 tick done or undone                            | #24, #26                               |
| S4 delete, including already-deleted              | #24, #26                               |
| S5 filter by one tag                              | #26                                    |
| Reload after every action                         | #25, #26                               |
| Interfaces 1–2 (shared, HTTP, errors, 413)        | #24                                    |
| Interfaces 3–4 (web client, accessible names)     | #25, #26                               |
| Testing strategy: e2e cleanup, smoke, coverage    | #27 (unit/API/component in each issue) |

## Risks and Mitigations

| Risk                                                                                                                  | Impact | Mitigation                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| #24 is the biggest slice (shared rules, store and four endpoints in five files)                                       | Med    | It goes first, so a slip fails fast; the store is tested through `app.request` with injected `now` and `newId`                       |
| Page XSS through todo text or tags on a public, writable list                                                         | High   | React text rendering only, never `dangerouslySetInnerHTML` (CONSTRAINTS); review checks it on both page issues                       |
| Coverage switched on last finds a gap below 80%                                                                       | Med    | Every issue ships its own tests; the last issue adds tests where a gap shows, never lowers the threshold                             |
| Once `test` is `vitest run --coverage`, a scoped `pnpm test <path>` measures a partial run and can fail the threshold | Low    | Only the last issue's `verify` runs after that change, and it runs the full `pnpm test`; `pnpm factory:check` never enables coverage |
| The e2e spec runs against staging, shared with real visitors, and CI retries                                          | Med    | Run-unique tag, `afterEach` cleanup through the API, final check that none remain; it is never `@smoke`                              |
| The `@smoke` spec runs against production after every release                                                         | High   | It stays read-only and changes in the same issue as `index.html`'s title                                                             |
| Anyone can delete everyone's todos                                                                                    | Low    | Accepted in ADR 0003 for a toy whose data empties on every deploy                                                                    |

## Assumptions

- **Shared code stays in `packages/shared/src/index.ts`** (and its tests in `index.test.ts`)
  rather than a new module file, so #24 fits five files. The store has no separate test
  file; `app.test.ts` covers it through `createApp({ store })`.
- **`productName` becomes "Tagged Todos" in #24** (it is part of interfaces section 1),
  so the heading changes first. The tab title and the `@smoke` spec change together in
  #27 (ADR 0004); until then the tab still reads "Factory Sandbox", and the
  release smoke check stays consistent because it reads the title from `index.html`.
- **Coverage arrives in the last issue**, the first that needs it (SPEC Testing Strategy): it
  changes the root `test` script, adds `@vitest/coverage-v8` and sets the threshold in
  `vitest.config.ts`. CI enforces it from then on.
- **#25 shows tags as text and done todos in `<s>`; #26 adds
  the checkbox, the Delete button, and turns tags into filter buttons.** This keeps each page
  slice usable on its own.
- **`verify` commands use the root scripts** (`pnpm test <path>`, `pnpm e2e <spec>`), because
  the apps have no `test` script of their own; `pnpm test <path>` was checked to run only the
  named tests.
- **Local e2e needs a running server** (`pnpm build`, then `node apps/api/src/index.ts`).
  Playwright's `webServer` config isn't added: the spec doesn't call for it, and Verify runs the
  suite against staging with `E2E_BASE_URL`.
- **All four issues are rated high risk**, each for its own reason: public API change and a
  delete endpoint; visitor text rendered into HTML; data deletion; the release `@smoke` spec and
  CI's `test` script. Root and `e2e/` files are given the `web` area, since they test the page.
- **Four issues, not three:** the five-file limit splits the page into two slices; SPEC success
  criterion 6 allows three or four.

## V1.1

Spec delta: [spec/SPEC-v1.1.md](../spec/SPEC-v1.1.md). Three issues, in two waves:

| Issue | Key                  | Story                          | Risk   | Depends on |
| ----- | -------------------- | ------------------------------ | ------ | ---------- |
| #42   | `page-done-count`    | S6, see how many are done      | low    |            |
| #43   | `page-filter-in-url` | S7, keep the filter in the URL | low    | #42        |
| #44   | `api-starter-todos`  | S8, starter todos              | medium |            |

- **#43 waits for #42** because both change `App.tsx` and its tests: run side by side, they would
  conflict.
- **#44 is the only API change**, so it runs alongside #42 in the first wave.
