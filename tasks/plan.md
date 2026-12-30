# Implementation Plan: version number in the footer

Source spec: [spec/features/footer-version.md](../spec/features/footer-version.md), with story S9
in [spec/SPEC.md](../spec/SPEC.md), [spec/interfaces.md](../spec/interfaces.md) sections 3 and 4,
[CONSTRAINTS.md](../CONSTRAINTS.md) and [docs/adr/](../docs/adr/).

Tasks are tracked as GitHub Issues labelled `factory:task`, created from
`spec/cycles/footer-version/plan.json` by the factory's `create-issues.mjs`. The task list below is
an ordered index of the plan's keys; the start step replaces them with issue numbers once the
issues exist.

## Overview

The page gets a footer that shows the app's version as plain text, for example `v0.1.4`, from the
first render and whatever the list is doing. The version is set when the page is built, through the
`release()` helper that `/healthz` already uses. It is one issue of five files: the build constant,
the footer, its component tests and the `@smoke` check that compares the footer with `/healthz`.

## Architecture Decisions

- **A build constant, not an API call.** `apps/web/vite.config.ts` already calls `release()` for
  `__RELEASE__` and `__ENVIRONMENT__`; `__VERSION__` joins them, so the footer and `/healthz` get
  their version from the same helper.
- **The footer sits outside `<main>`**, as its sibling in `App`, so it has the `contentinfo` role
  and doesn't depend on the list's state.
- **No fallback for a missing constant.** A build without it must fail its checks, not show a
  made-up version.
- **One issue, not two.** The footer can't be shown without the constant, and only the `@smoke` spec
  compares the built page with `/healthz`, so splitting would leave a half that isn't proven.

## Task List

### Phase 1: The footer

- [ ] `page-footer-version`: Show the app's version in the page footer (high)

### Checkpoint: Complete

- [ ] `pnpm factory:check`, `pnpm test` (line coverage at or above 80%) and `pnpm build` pass
- [ ] `pnpm e2e` passes on staging, where the footer shows `v` and the `version` from `/healthz`
- [ ] Ready for the release PR (Gate 2)

### Spec coverage

| Requirement                                           | Covered by `page-footer-version`             |
| ----------------------------------------------------- | -------------------------------------------- |
| The footer's whole text is `v` and the version        | Criterion 1; tests in criterion 3            |
| There from the first render, in all four list states  | Criterion 3                                  |
| The same version `/healthz` reports                   | Criteria 2, 4 and 5                          |
| Set at build time; no API call, dependency or styling | Criteria 1 and 2                             |
| The `@smoke` spec only reads                          | Criterion 4                                  |
| `factory:check`, `test`, `build` and `e2e` pass       | Verify, criterion 5 and the checkpoint above |

## Risks and Mitigations

| Risk                                                                                                                                     | Impact | Mitigation                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| The `@smoke` spec runs on production after every release, and a failure rolls the release back                                           | High   | It only reads, takes the version from `/healthz` instead of a fixed number, and runs on a local build before the PR and on staging in Verify |
| The constant is missing from the build, so the page crashes with a `ReferenceError`; component tests can't see this because they stub it | High   | Verify builds the page and fails if the name `__VERSION__` is still in the bundle; the `@smoke` spec checks the built page                   |
| Every existing `App` test fails once `App` reads `__VERSION__`, since Vitest doesn't use `apps/web/vite.config.ts`                       | Med    | Stub it in `beforeEach` of `App.test.tsx`, after the `vi.unstubAllGlobals()` there, which would otherwise remove it                          |
| A browser reuses a cached page after a release and shows the old version                                                                 | Low    | Accepted in the feature file: reloading shows the new one. Changing the API's cache headers is out of scope                                  |
| A cloud session's Chromium isn't the build Playwright looks for, so `pnpm e2e` can't start it                                            | Low    | The factory plugin's `scripts/browsers.mjs` prints a folder to use as `PLAYWRIGHT_BROWSERS_PATH`; criterion 5 says so                        |

## Assumptions

- **High risk, for the smoke spec alone.** The rubric doesn't list `e2e/smoke.spec.ts` by name, but
  `release.yml` runs it to decide whether to roll back, so it counts as a release file, as it did in
  #27. The rest of the issue would be low.
- **Verify runs the whole `pnpm test`.** It takes seconds, and `pnpm test <file>` fails the 80%
  coverage threshold because it counts the files that weren't tested.
- **Verify doesn't run Playwright**, which needs a running server and a matching browser. The
  `@smoke` run is criterion 5 instead.
- **The component tests stub a version that isn't the real one**, so a number typed into `App` fails.
- **The V1 and V1.1 plans are replaced here.** Their issues (#24–#27 and #42–#44) are all closed, and
  git history keeps the old text.
