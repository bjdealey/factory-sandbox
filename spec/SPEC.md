# Spec: Tagged Todos — V1

Source: [INTENT.md](INTENT.md). Contracts: [interfaces.md](interfaces.md). Decisions:
[docs/adr/](../docs/adr/). Limits: [CONSTRAINTS.md](../CONSTRAINTS.md).

## Objective

Tagged Todos is one shared todo list on the web. Anyone with the URL can add a todo with a few
tags, tick it done or undone, delete it, and show only the todos with one tag. It's a toy: its
job is to give the factory a real but tiny product to build end to end (Milestone 1,
Checkpoint 6), in about three issues (at most four, given the five-file limit per issue).

Todos are kept in the API's memory. Every deploy or restart starts with an empty list; that is
intended, not a bug.

### User stories and acceptance criteria

**S1. See the list.** As a visitor, I open the page and see every todo, newest first.

- The page heading and the browser tab both read **Tagged Todos**.
- A line under the heading says: "One list, shared with everyone who has this link. It's
  emptied on every deploy."
- Each todo shows its text, a done checkbox and its tags as buttons.
- With no todos, the page says "No todos yet."
- If the list can't be loaded, an alert says so and offers a "Try again" button.

**S2. Add a todo with tags.** As a visitor, I type a todo and, optionally, tags separated by
commas, then press Add (or Enter).

- The new todo appears at the top of the list; the form clears. If a tag filter was on, it
  goes back to **All**, so the new todo is always visible.
- Tags are trimmed and lower-cased, empty entries are dropped and duplicates are merged, so
  `Home, work, home,` becomes `home`, `work`.
- Text is 1–200 characters after trimming. A todo has at most 5 tags; each tag is 1–20
  characters of `a-z`, `0-9` or `-` and starts with a letter or digit.
- Breaking a rule shows a message next to the form saying which rule, and nothing is added.
  The server checks the same rules and is the authority.
- When the list already holds 50 todos, adding is refused with "The list is full (50
  todos). Delete one first."

**S3. Tick a todo done or undone.** As a visitor, I tick a todo's checkbox.

- The todo shows as done (its text struck through with `<s>`) and stays done when the page is
  reloaded.
- Ticking it again marks it not done.

**S4. Delete a todo.** As a visitor, I press a todo's Delete button.

- The todo disappears from the list at once and for everyone who reloads.
- Deleting a todo that someone else already deleted removes it from my list without an error.

**S5. Filter by one tag.** As a visitor, I click a tag.

- A filter bar above the list shows **All** plus every tag in use, in alphabetical order.
  Clicking a tag there, or on a todo, shows only the todos that have that tag; the chosen tag is
  marked as pressed.
- Clicking the chosen tag again, or **All**, shows every todo.
- If the last todo with the chosen tag is deleted, the filter goes back to **All**.
- Filtering happens in the page over the loaded list (at most 50 todos); the API has no
  filter parameter.

**S9. See which version is live.** As a visitor, I read the app's version at the bottom of the
page. (S6–S8 are in [SPEC-v1.1.md](SPEC-v1.1.md); the feature is in
[features/footer-version.md](features/footer-version.md).)

- The page ends with a footer whose whole text is `v` followed by the version, for example
  `v0.1.4`. It is plain text: no link and no styling.
- The footer is there from the first render, whether the list is loading, empty, filled or
  couldn't be loaded.
- The version is set when the page is built and is the one `/healthz` reports for the same
  deployment. The page makes no request for it. A browser that reuses a cached page after a
  release shows the old version until it's reloaded.

### What "shared" means

There is one list for everyone. There is no live sync: a visitor sees other people's changes
when they reload, or after any add, tick or delete of their own, because the page reloads the
whole list from `GET /api/todos` after every one of those, whether it succeeded or failed
(including "the list is full"). Last write wins.

## Tech Stack

The template's, unchanged. No new runtime dependencies in V1.

- **Language:** TypeScript (strict), Node.js 22.18 or later, pnpm workspaces.
- **Web:** React 19 + Vite 8, in `apps/web`. No stylesheet and no UI library in V1: plain
  semantic HTML (`<s>` for done todos, `aria-pressed` for the chosen tag).
- **API:** Hono 5 on `@hono/node-server`, in `apps/api`. The same process serves `/healthz`,
  `/api/*` and the built SPA.
- **Shared:** `packages/shared`: the `Todo` types, the limits and the validation both apps use.
- **Storage:** an in-memory store inside the API process (see ADR 0002).
- **Hosting:** Railway, one service and one replica per environment (staging from `develop`,
  production from `main`).
- **Errors:** Sentry (`@sentry/node`, `@sentry/react`), already wired.
- **Tests:** Vitest 5 (+ Testing Library and jsdom for the web), Playwright for end to end.

## Commands

```
pnpm install                                  install everything
pnpm --filter @factory-sandbox/api dev        API on http://localhost:3000 (restarts on change)
pnpm --filter @factory-sandbox/web dev        web on Vite's port, proxying /api to :3000
pnpm factory:check                            typecheck, lint, format check, tests for what changed
pnpm typecheck                                tsc --noEmit
pnpm lint                                     eslint . && prettier --check .
pnpm format                                   prettier --write .
pnpm test                                     vitest run (every unit and component test)
pnpm e2e                                      playwright test (E2E_BASE_URL picks the target)
pnpm build                                    build every app (web: vite build + Sentry debug IDs)
```

## Project Structure

```
apps/api/src/app.ts          createApp(): /healthz, /api/todos routes, SPA, error handler
apps/api/src/todos.ts        the in-memory todo store (new)
apps/api/src/*.test.ts       API tests, next to the code
apps/web/index.html          <title>Tagged Todos</title>
apps/web/src/App.tsx         the page: form, filter bar, list
apps/web/src/api.ts          typed fetch helpers for /api/todos (new)
apps/web/src/*.test.tsx      component tests, next to the code
packages/shared/src/         Todo and ApiError types, limits, messages, normaliseTags(), validators
e2e/                         Playwright specs; only side-effect-free ones carry @smoke
spec/                        INTENT, SPEC, interfaces (this folder)
docs/adr/                    architecture decisions
tasks/plan.md                the plan; issues labelled factory:task are the tickets
```

New files may be added under these folders. An issue lists at most five likely files (the
factory planner's rule; `pnpm-lock.yaml` rides along with `package.json` and isn't counted), so
V1 is expected to come out at three or four issues.

## Code Style

Prettier (`singleQuote`, `printWidth` 100) and the repo's ESLint config decide formatting.
Routes stay inside `createApp()` and are registered **before** its `/api/*` 404 catch-all.
Dependencies such as the store are passed in, so tests can give each case a fresh one:

```ts
import { MESSAGES, validateNewTodo } from '@factory-sandbox/shared';

export function createApp({ release, webDist, onError, store = createTodoStore() }: AppOptions) {
  const app = new Hono();

  app.post('/api/todos', async (c) => {
    const result = validateNewTodo(await c.req.json().catch(() => null));
    if (!result.ok) return c.json({ error: 'invalid', message: result.message }, 400);
    const added = store.add(result.value);
    if (!added.ok) return c.json({ error: 'full', message: MESSAGES.listFull }, 409);
    return c.json({ todo: added.todo }, 201);
  });
  // ...
}
```

- Names: `camelCase` functions and values, `PascalCase` types and components, files in
  `kebab-case` or matching their main export.
- Errors the visitor sees are plain sentences; API errors are JSON `{ error, message }` as in
  [interfaces.md](interfaces.md). Internal details never reach a response.
- Comments say why, not what.

## Testing Strategy

- **Unit (Vitest):** `packages/shared` validation and tag normalising, every rule and edge
  (0 and 5 tags, 6 tags, 200 and 201 characters, duplicates, bad characters).
- **API (Vitest, `app.request`)**: every endpoint's success and error cases, the 50-todo cap,
  the body-size limit and newest-first ordering, each test with its own store.
- **Component (Vitest + Testing Library, jsdom):** the page with `fetch` stubbed: empty state,
  adding, validation messages, ticking, deleting, the filter bar, the load-error alert, and the
  footer in the loading, empty, filled and load-error states.
- **End to end (Playwright, `e2e/`):** one spec walks add → tick → filter → delete against a
  running server. It is **not** tagged `@smoke`. Staging's list is shared with real visitors
  and CI retries a failed spec once, so the spec:
  - marks everything it makes with a run-unique id (for example `e2e-` and 8 random
    characters), used as one of each todo's tags and in its text;
  - deletes every todo carrying that tag through `DELETE /api/todos/:id` in `afterEach`, pass or
    fail;
  - ends by checking through `GET /api/todos` that no todo with that tag is left.
- The existing `@smoke` spec stays side-effect free (it runs against production) and checks the
  new title. It also reads `/healthz` and checks that the footer shows `v` and that `version`
  (S9).
- Every change has tests; `pnpm factory:check` passes before a task is done.
- **Coverage:** line coverage of at least 80% over `apps/*/src` and `packages/*/src` (entry
  points such as `index.ts` and `main.tsx`, and the Sentry wiring, excluded). The thresholds and
  include/exclude lists live in `vitest.config.ts`, but coverage is switched on **only** by the
  root `test` script (`vitest run --coverage`), so CI's `pnpm test` enforces it while
  `pnpm factory:check`'s partial `vitest run --changed` runs don't measure it. The first issue
  that needs it adds `@vitest/coverage-v8` (dev dependency). See
  [CONSTRAINTS.md](../CONSTRAINTS.md).

## Boundaries

- **Always:** validate input on the server with the shared rules; keep routes before the
  `/api/*` catch-all; give each test its own store; keep `@smoke` specs free of side effects;
  run `pnpm factory:check`.
- **Never without a spec change (nobody can be asked after Gate 1):** a new runtime
  dependency; a database or any storage that outlives the process; more than one replica;
  changes to CI or release workflows. If an issue seems to need one, don't do it: record the
  issue as blocked in the factory ledger, with the reason, and move on (per CLAUDE.md).
- **Never:** commit secrets; edit `.claude/settings*.json`, `.factory/hooks/**` or
  `.github/workflows/release*.yml`; push to or merge into `main`; render todo text as HTML.

## Success Criteria

1. On staging, a visitor can add a todo with tags, tick it, filter by one of its tags and
   delete it, and the page title and heading read "Tagged Todos". For this toy, staging counts
   as "the live page" in INTENT's success line: it runs the same build that's released, and
   it's where Verify can change data.
2. On production, after Gate 2, the release's `@smoke` check passes: the page loads with the
   title "Tagged Todos". It changes no data. The owner may try the four actions there by hand.
3. `GET`, `POST`, `PATCH` and `DELETE` on `/api/todos` behave as in
   [interfaces.md](interfaces.md), including the 400, 404, 409 and 413 cases.
4. The 51st todo is refused with 409, and the page says the list is full.
5. `pnpm factory:check`, `pnpm test` (with coverage) and `pnpm e2e` pass; the e2e spec leaves
   no todo carrying its run tag behind.
6. On staging and production, the footer shows `v` and the `version` that `/healthz` reports
   (S9).
7. The factory builds it from three or four `factory:task` issues without asking the owner
   anything.

## Out of Scope (Deferred)

- **Accounts and private lists:** V1 is one shared list; per-person lists need sign-in.
- **Keeping todos across deploys:** needs a database (Railway Postgres) and migrations.
- **Editing a todo's text or tags after adding it:** delete and re-add instead.
- **Filtering by more than one tag, search, sorting options:** one tag at a time is enough to
  prove tags work.
- **Due dates, priorities, reminders.**
- **Live sync between visitors:** changes show on reload.
- **Rate limiting:** the 50-todo cap and input limits bound memory for a toy.
- **Remembering the filter in the URL.**
- **Native mobile and desktop apps:** later milestones; V1 is web + API.

## Open Questions

None. Choices made without asking are listed under "Assumptions" in
[INTENT.md](INTENT.md) and in the ADRs.
