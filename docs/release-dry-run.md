# Release dry run

This sandbox is where the factory plugin's release path was first tried for real (task T31). Each
release goes from `develop` to `main` through a PR that the owner merges; `release.yml` then deploys
production.

| Check                                                                        | Release   |
| ---------------------------------------------------------------------------- | --------- |
| A merge into `main` deploys production, and `/healthz` shows its SHA         | v0.0.1    |
| A merge that changes only `docs/` deploys nothing                            | this page |
| A release that fails its smoke check rolls back by itself and opens an issue | v0.0.2    |

The evidence (Actions runs, the rollback issue) is recorded in the factory repo, under
`docs/smoke/`.
