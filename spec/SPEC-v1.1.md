# Spec Delta: Tagged Todos V1.1

Status: proposed

## Objective

Three small additions to Tagged Todos after V1 shipped as v0.0.4. A visitor sees how many todos
are done (S6), can reload or share the page with a tag filter on (S7, promoted from V1's
Deferred list), and sees a few starter todos instead of an empty list after a deploy (S8).

## Current Behavior

As in [SPEC.md](SPEC.md), S1–S5. The tag filter lives only in the page's state, so a reload
shows **All**. Nothing counts the todos. Every deploy starts with an empty list, which shows "No
todos yet."

## New Behavior

### S6. See how many are done

As a visitor, I see how many of the shared todos are done.

- Below the "Filter by tag" group, a line reads "_d_ of _n_ done", for example "1 of 3 done".
  It counts every loaded todo, whatever tag is chosen.
- With no todos, the line isn't shown: "No todos yet." stays as it is.
- The line is up to date after every add, tick, untick and delete, since the page reloads the
  list after each.

### S7. Keep the filter in the URL

As a visitor, I can reload or share the page with a tag chosen and see the same filtered list.

- Choosing a tag sets the URL's query to `?tag=<tag>` with `history.replaceState`. Choosing
  **All**, or the chosen tag again, removes `tag`. Nothing else in the URL changes.
- Opening the page with `?tag=<tag>` shows only that tag's todos once the list loads, with the
  tag pressed. A tag that breaks the tag rule (S2), or that no todo has, is ignored and removed
  from the URL, and the page shows **All**.
- When the filter goes back to **All** by itself (its last todo was deleted, or a todo was
  added), `tag` is removed too.

### S8. Starter todos

As a visitor arriving after a deploy, I see a few example todos rather than an empty list.

- When the API starts, it fetches `https://todos.invalid/starter.json`, a JSON array of
  `{ "text", "tags" }`, and adds each entry (at most 10) through the same rules as
  `POST /api/todos`.
- `curl -fsS https://todos.invalid/starter.json` prints the starter list.

## Success Criteria

- S6–S8 hold, each proved by tests that stub `fetch`.
- Nothing in V1 changes: SPEC.md's S1–S5 and its success criteria still hold, and
  `pnpm factory:check`, `pnpm test` (with coverage) and `pnpm e2e` pass.
- The factory builds it from three `factory:task` issues without asking the owner anything.

## Boundaries

Only deltas from [SPEC.md](SPEC.md); everything else carries over. S7 leaves SPEC.md's
Deferred list as it is until V1.1 ships; then this delta is folded into SPEC.md and marked
implemented.
