# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-30

### Added

- Show the app's version in the page footer (#72) (#73)

## [0.1.4] - 2026-12-29

### Fixed

- Staging now deploys the commit `sync-develop` pushes after a release or hotfix

## [0.1.3] - 2026-12-29

### Added

- The `staging-sentry` workflow, which checks that an error on staging reaches Sentry

### Changed

- The test-error route outside production is now `POST /api/debug-sentry?id=<digits>`, and limits how often it reports

## [0.1.2] - 2026-12-22

### Fixed

- `GET /api/todos` answers 400, not 500, when `?since` isn't a time

## [0.1.1] - 2026-12-22

### Added

- `GET /api/todos?since=<ISO time>` lists only the todos added at or after that time

## [0.1.0] - 2026-12-21

### Added

- Keep the chosen tag filter in the page URL (#43) (#48)
- Show how many todos are done under the filter bar (#42) (#46)

### Fixed

- SPA catch-all now registered before /api routes: every GET /api/* returns index.html (#53) (#55)
- Staging web origin serves HTML for /api/* so todos E2E fails (#51) (#56)
- /api/debug-sentry returns the page, so no Sentry test event (#52) (#54)

### Changed

- register the page's routes before the API's (#50)

## [0.0.4] - 2026-12-21

### Changed

- Create a Sentry release for each develop SHA (#36) (#39)
- Report web-side todo errors to Sentry with a feature tag (#35) (#38)
- Add GET /api/debug-sentry test-event route, off in production (#34) (#37)
- Prove the Tagged Todos page end to end, with the tab title and coverage enforced (#27) (#33)
- Tick, delete and filter todos by one tag on the page (#26) (#32)
- Show the shared list on the page and add todos with tags (#25) (#30)
- Serve the shared todo list from the API with the shared rules (#24) (#29)

## [0.0.3] - 2026-12-16

### Fixed

- production /healthz reports the release's SHA again (#16)

## [0.0.2] - 2026-12-16

### Fixed

- production /healthz reports a wrong SHA, to test rollback (#14)

## [0.0.1] - 2026-12-16

### Fixed

- label bug reports bug only (#5)
- set Railway's service settings with IaC, not railway.json (#10)
