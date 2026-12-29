# Staging

Railway deploys staging from `develop`, on every push. "Wait for CI" is off for the staging `app`
service, because the commit `sync-develop` pushes after a release or hotfix has no push-triggered
CI run, and Railway would wait for one forever (bjdealey/factory#54).

So staging can run a commit whose `ci` failed. Pull requests still run `ci` before they merge into
`develop`, and `/factory:verify` doesn't open a release PR while `ci` is red on `develop`.

To see which commit staging runs, open `/healthz` on its address: `sha` is the commit.
