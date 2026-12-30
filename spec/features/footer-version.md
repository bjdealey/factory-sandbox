# Feature: version number in the footer

Confirmed by the owner on 30 December 2026. Request: "show the app's version number in the footer".

- **Outcome:** the page has a footer (it has none today) that shows the app's version as plain
  text, for example `v0.1.4`.
- **User:** the owner, or any visitor, checking which release is live without opening `/healthz`.
- **Constraint:** the version is set when the page is built, from the root `package.json` through
  the existing `release()` helper. No new API call, dependency or styling.

## What they can do

As a visitor, I open the page and read the version at the bottom.

- The footer's whole text is `v` followed by the version, for example `v0.1.4`.
- It is there from the first render, whatever the list is doing: loading, empty, filled or failed
  to load.
- It is the same version that `/healthz` reports for the same deployment.

## How it's checked

- Component tests: the footer shows `v` and the build's version while the list is loading (a
  `fetch` that never settles), when it is empty, when it has todos and when it can't be loaded.
- The `@smoke` end-to-end spec reads `/healthz` and checks that the footer shows `v` and that
  `version`. It only reads, so it's safe on production, where it runs after every release.
- `pnpm factory:check`, `pnpm test` (with coverage), `pnpm build` and `pnpm e2e` pass.

## Assumptions

- The format is `v` then the version, with no label in front of it.
- "Why now" wasn't stated: it's a small, visible change to run through the factory.
- Staging shows the last version number until a release bumps it, so two unreleased staging builds
  show the same one. `/healthz` still tells them apart by commit.
- The footer names the version of the page the browser is showing. Browsers may reuse a cached page
  for a while after a release, so a returning visitor may need to reload to see the new version.
- If the page itself crashes, the existing "Something went wrong" message replaces everything, the
  footer included.

## Out of scope

- The commit SHA, the environment's name and the build date.
- A link to the changelog or to the release.
- Any other footer content, and any styling.
- Changes to the API or to `/healthz`.

## What it changes

| File                 | Change                                                                      |
| -------------------- | --------------------------------------------------------------------------- |
| `spec/SPEC.md`       | Adds story S9 (the version in the footer) and what the `@smoke` spec checks |
| `CONSTRAINTS.md`     | none                                                                        |
| `spec/interfaces.md` | Adds the `__VERSION__` build constant and the footer's role and text        |
| `docs/adr/`          | none                                                                        |
