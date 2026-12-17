# Release dry run

This sandbox is where the factory plugin's release path was first tried for real (task T31). Each
release goes from `develop` to `main` through a PR that the owner merges; `release.yml` then deploys
production.

| Check                                                                        | Release              |
| ---------------------------------------------------------------------------- | -------------------- |
| A merge into `main` deploys production, and `/healthz` shows its SHA         | v0.0.1               |
| A release that fails its smoke check rolls back by itself and opens an issue | v0.0.2 (rolled back) |
| The next release after a rollback deploys normally                           | v0.0.3               |
| A merge that changes only `docs/` deploys nothing                            | this page            |

v0.0.2 was a deliberate drill: production's `/healthz` reported `rollback-drill` instead of the
release's SHA, so the smoke check failed, v0.0.1 was redeployed, and an issue was opened. v0.0.3
reverted the drill.

The evidence (Actions runs, the rollback issue) is recorded in the factory repo, under
`docs/smoke/`.
