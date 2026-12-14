# Optional backup clock for Mumbai A1

This standalone Cloudflare Worker has no HTTP route. It wakes at minutes 11 and 41 UTC.
It checks the public launch marker, then the latest 20 main runs of the bootstrap workflow.
Any active run, or a run created within 25 minutes (including inspections), suppresses dispatch.
With a gap, it requests one owner-authenticated backup poll against main. Missing history
and failed reads stop dispatch. A closed launch marker still stops the timer from dispatching.

The clock is independent of GitHub cron. GitHub Actions and Oracle must still be reachable.
A delayed cron can arrive just after a dispatch. Both runs are serialized and use the same
durable launch lock. No Oracle credentials, SSH key, permit or review digest go in the Worker.

## Activate after reviewing the new bootstrap

1. Follow the [upgrade and inspection steps](../oci-watch/BOOTSTRAP.md#scheduling-reliability).
   Verify unattended polling on protected main. Leave the optional backup switch off for now.
2. In GitHub create an expiring fine-grained token as the repository owner for
   **Ishan-K9868/socraticDev-final only**, with Actions read/write for workflow dispatch
   and Issues read for marker lookup. Actions write can trigger other workflows in this
   repository too. Only use a trusted account and keep this token out of Git and logs.
3. From this directory, use an authenticated Cloudflare Workers account and Wrangler 4.
   Review the account and plan before deployment. Enter the token only at the secret prompt.

   ```sh
   npx wrangler@4 login
   npx wrangler@4 deploy
   npx wrangler@4 secret put DISPATCH_TOKEN
   ```

4. In GitHub repository Actions variables set `OCI_BACKUP_ENABLED` to `true`.
   Watch the Worker logs and Actions list. The Worker reports a requested poll on dispatch.
   Verify the actual capacity result in the bootstrap job summary. A dispatch can skip
   the live job if any gate is closed. Never resend an uncertain launch.
5. After the attempt remove the backup switch, revoke the token and delete this Worker.
   Follow the bootstrap cleanup instructions to revoke provisioning access.

For an existing trusted independent scheduler, the equivalent owner command is
`gh workflow run oci-claim.yml --repo Ishan-K9868/socraticDev-final --ref main -f backup_poll=true`.
This is a **live** request. Do not use both backup clocks.
