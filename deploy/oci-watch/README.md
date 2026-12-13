# Mumbai A1 capacity watch

This optional [GitHub workflow](../../.github/workflows/oci-capacity.yml) checks for
`VM.Standard.A1.Flex` in Mumbai. It has no VM launch, capacity reservation, disk,
network creation or account upgrade code. **It starts disabled.** The default
manual run uses synthetic data, needs no secrets and never calls Oracle.

For a single automatic attempt use the [separate bootstrap guide](BOOTSTRAP.md)
instead of activating this workflow. Keep the reporting user restricted in both modes.
The [identity setup](BOOTSTRAP.md#identity-setup) is the same in both modes.

## Before enabling live requests

* Verify that **CreateComputeCapacityReport** requests are free on your Oracle account
  without trial credits. Check [Oracle pricing](https://www.oracle.com/cloud/price-list/)
  or ask Oracle support about this specific operation. If unsure, leave polling off.
  [A capacity report](https://github.com/oracle/terraform-provider-oci/blob/master/website/docs/r/core_compute_capacity_report.html.markdown)
  describes availability at a point in time. An available result gives no pricing
  or [Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
  guarantee and holds no capacity.
* The job requires this repository to be public, uses a standard Ubuntu runner
  and saves no artifacts or caches. Check [GitHub billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
  for changes before enabling it. Only the main branch can run it. Keep write
  access restricted to trusted maintainers since workflows can access secrets.
* Create a **dedicated non-admin user** for the monitor with an API signing key,
  no other groups with privileges and no console password. Never use a personal
  administrator key. In [OCI IAM](https://docs.oracle.com/en-us/iaas/Content/Identity/Reference/corepolicyreference.htm),
  grant only the capacity report operation in the root compartment. An example
  policy for a group in the default identity domain is

  ```text
  Allow group SocraticCapacityReaders to manage all-resources in tenancy where all {request.permission = 'COMPUTE_CAPACITY_REPORT_CREATE', request.operation = 'CreateComputeCapacityReport', request.region = 'BOM'}
  ```

  All three conditions must remain in place. Verify the policy in your tenancy
  and review group membership for additional grants. If Oracle rejects the
  policy or returns 403, leave the job off and review the permissions. Never
  grant general compute or administrator access to resolve an error.

## Setup

1. Under **Actions → Mumbai A1 capacity watch → Run workflow**, choose main and
   leave both checkboxes clear. Check the offline tests pass. Locally run
   `node --test deploy/oci-watch/check.test.mjs` with Node 22 or newer.
2. After verifying pricing, add these four **repository secrets** in
   [Settings → Secrets and variables → Actions](https://github.com/Ishan-K9868/socraticDev-final/settings/secrets/actions).
   Use the monitor user's API key configuration preview for the identifiers.
   Enter values directly in GitHub, never in an issue, commit or chat.

   | Secret | Value |
   | --- | --- |
   | `OCI_WATCH_TENANCY` | Tenancy OCID, also the root compartment |
   | `OCI_WATCH_USER` | Dedicated report user's OCID |
   | `OCI_WATCH_AD` | Complete Mumbai availability domain including the tenancy prefix. In the existing Cloud Shell session, run `echo "$AD"` |
   | `OCI_WATCH_PRIVATE_KEY` | Multiline unencrypted RSA PEM for that user's API key, at least 2048 bits. The public fingerprint is derived locally |

   To check formatting without any Oracle requests, run the workflow as the owner
   with only **Validate monitoring credentials offline** (the validate input) selected.
   This checks local parsing and does not prove that Oracle accepts the key.
   For one authenticated test after verifying pricing, set the repository variable
   `OCI_WATCH_ENABLED` to `manual` and run with only **Query OCI** selected.
   This requests one 2 OCPU / 12 GB report. Also select **Also check 1 OCPU**
   to try 1 OCPU / 6 GB only if Oracle reports the larger size is full.
   Manual mode never creates issues, schedules polling or launches a VM. Remove the variable to disable live checks.

3. Make sure Issues and GitHub mention notifications are enabled. In the
   [Variables tab](https://github.com/Ishan-K9868/socraticDev-final/settings/variables/actions)
   set the repository **variable** `OCI_WATCH_ENABLED` to `true` last. This enables
   scheduled checks. For an immediate live run, select the live checkbox.
4. Each scheduled run at minutes 13 and 43 UTC checks 2 OCPUs / 12 GB, then
   1 OCPU / 6 GB only if the first report says out of capacity. At most 96
   scheduled report requests per day, plus manual runs. GitHub can delay or
   drop scheduled jobs and [disable schedules after 60 days of repository inactivity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
   Check failed runs for authentication errors or throttling. There are no retries
   inside a run.
5. On availability, the workflow opens one **public** issue mentioning the owner
   with the size and time. It skips further polls while that bot-created issue
   remains open with its original title. Close it to resume. An alert can go
   stale immediately. Verify remaining compute, storage and network allowances
   before considering any manual launch.
6. To stop, disable the workflow in Actions, cancel any running job and remove
   the variable. Revoke the signing key in Oracle and remove the GitHub secrets
   when retiring the monitor.
