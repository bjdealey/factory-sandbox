# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
