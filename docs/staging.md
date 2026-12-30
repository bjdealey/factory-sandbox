# Staging

Railway deploys staging from `develop`, once the commit's checks pass ("Wait for CI").

It holds a commit GitHub's bot pushed until someone clicks Approve on the deployment. So no
workflow pushes to `develop`: after a release or hotfix, the factory's next Build or Verify merges
`main` back with the owner's sign-in (bjdealey/factory#54).

To see which commit staging runs, open `/healthz` on its address: `sha` is the commit.

If staging doesn't follow a merge, look at that commit's checks on GitHub first: Railway doesn't deploy
a commit with a failed check.
