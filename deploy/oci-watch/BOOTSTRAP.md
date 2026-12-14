# One private Mumbai A1 VM

The [one-time workflow](../../.github/workflows/oci-claim.yml) is off by default.
A manual run with all checkboxes clear only tests synthetic data. No cloud login
is needed for that run. This is a bootstrap VM only. It has **no public IP**,
installs no software and opens no ports. Plan private access and outbound
connectivity separately before hosting anything.

## Unattended polling (optional)

Use this path instead of the one-day activation steps below when promotional
usage is acceptable, the account will stay Free Tier, and the tenancy is
dedicated to this single VM. Retain the separate identities, verified quotas,
private network, protected branch and environment. Do not run other workloads
in this tenancy. Stop the workflow before changing the account or quotas.

1. Keep the existing promo permit and inspected targets. The initial declared
   allowance must cover a 31-day month. A past date is accepted only in this
   explicit mode. Add the following restricted read statement at root.

```text
Allow group SocraticBootstrap to read all-resources in tenancy where all {request.region='BOM', any {request.operation='GetResourceAvailability', request.operation='RequestSummarizedUsages'}}
```

2. Run the one-time bootstrap manually on main with **Include current billing** and **Inspect** selected. Leave **Live backup poll** off.
   The owner must see **Unattended inspection passed**. The summary shows a
   fresh review digest. Put that digest in the repository variable
   `OCI_CLAIM_REVIEW`. It binds the permit, targets, identity keys, domain,
   workflow and execution modules. Changes to those require another review.
   Other app commits and UTC month changes do not invalidate it.
3. Use the three launch statements below only in the target compartment.
   For persistent waiting remove the timestamp conditions only if you accept
   standing launch access. Keep the Mumbai and LaunchInstance conditions.
   The IAM key could launch independently of GitHub while this policy exists.
   Revoke the launch policy and signing key immediately after the attempt.
4. Set `OCI_CLAIM_ENABLED` to **unattended** last, with `OCI_WATCH_ENABLED`
   unset or manual. The old value true is still the short-lived mode.
   Stop by removing the switch and cancelling outstanding runs.

At each scheduled poll, query current UTC month usage and cost. Any reported
nonzero cost or compute/storage activity, incomplete response, or failed check
blocks that run. Reports can lag and an empty report only means no rows were
returned. This cannot detect account upgrades or guarantee price or capacity.
At inspection and before a launch, verify all eight effective quotas, empty
inventory, home region, image, subnet and shape. The first and last five minutes
of each UTC month are excluded. The issue lock below still applies even on an
ambiguous response. GitHub can delay or disable schedules in inactive public
repositories. Check the Actions page periodically.

## Scheduling reliability

GitHub can [delay or drop scheduled events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).
A missed trigger produces no job to retry. Extra slots improve the odds but do not guarantee a cadence.
Read the bootstrap step summary for the UTC outcome. A skipped capacity watch is expected during claims.

**Upgrading an active setup** · Merge the reviewed change into main. Before any new launch,
repeat step 2 above and replace the repository variable `OCI_CLAIM_REVIEW` with the new digest.
The old digest intentionally blocks the changed code. No permit or API key replacement is needed
if those values are unchanged. Verify that the next run contains a bootstrap result.
A successful test alone does not prove a capacity check ran.

The [independent backup](../oci-timer/README.md) is optional and disabled by default.
It needs a separate clock and the repository variable `OCI_BACKUP_ENABLED=true`.
The owner can also request one live backup poll on protected main by selecting **only**
the first checkbox. It can launch a VM. An inspection cannot launch, and combining
backup and inspection skips the bootstrap job. Neither reruns nor other actors qualify.
All live polls share concurrency, billing, inventory, review, quota and launch locks.
Retire the timer and remove both switches after an attempt.

## Questions to resolve before enabling either workflow

Check the current [Always Free terms](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
and [price list](https://www.oracle.com/cloud/price-list/) for this specific tenancy.
Ask Oracle support about gaps. A trial balance, service limit, available shape or
zero estimate after promotion credits cannot establish the answers.

1. Is the account still on Free Tier without a paid upgrade, with Mumbai as its
   sole subscribed region and home? Does its free allowance survive trial expiry?
2. Does Oracle charge anything, including against promotional credits, for
   Cloud Shell, two IAM users in the existing free domain, API signing keys,
   repeated CreateComputeCapacityReport (up to 192 scheduled calls/day plus up to 96 from optional backup dispatches), the
   inventory calls below, or unsuccessful launch requests?
3. What are the monthly free A1 OCPU-hour and memory GB-hour allowances,
   the reset time, and the remaining amounts including pending usage? Can
   one A1 Flex at 2 OCPUs / 12 GB or 1 OCPU / 6 GB run continuously at
   zero cost in Mumbai in a 31-day month? These sizes need up to 1,488 /
   8,928 or 744 / 4,464 units respectively.
4. Are the exact Oracle platform image (Canonical Ubuntu 24.04 ARM64),
   one 50 GB Balanced boot volume at 10 VPUs/GB, and private IPv4 VNIC in
   an existing VCN and subnet free? What storage and performance allowances
   remain including all boot and block volumes? Do any mandatory fees, default
   backups, organization policies, premium services or regional exceptions apply?
5. Is this a new tenancy with only root and one dedicated child compartment,
   one availability domain and no other consumers, concurrent launches or
   automation? Can an operator enforce this exclusivity until the VM is retired?
   Are the IAM conditions and compartment quotas below supported and tested?

If any answer is unclear, stop. A prior user's deleted resources may still
count towards this month's usage. The workflow cannot inspect account upgrades,
pricing, accrued monthly usage or future use. It relies on your explicit
attestation, and its inventory check cannot prevent a concurrent launch elsewhere.

## Identity setup

1. In Oracle Console go to **Identity & Security → Domains → Default** in the
   root compartment. Use the existing free domain. Under **Groups** create
   `SocraticCapacityReaders`. Under **Users** create a non-admin local user
   `socratic-watch`, using an email you control if required. Add it only to
   that group and check all inherited grants. Use an API-only user with
   console password capability disabled. Never use the account owner's API key.
2. Go to **Identity & Security → Policies → root compartment → Create policy**.
   Use the manual editor and the exact [report policy](README.md#before-enabling-live-requests).
   Keep all conditions together. Validate the group name, permission and region
   in Oracle. Do not grant administrator or general instance access if it fails.
3. On **Domains → Default → Users → socratic-watch → API keys** choose **Add API
   key → Generate API key pair**, download the private PEM securely and add the
   key. Copy `user` and `tenancy` from the configuration preview. Obtain the full
   AD name with `echo "$AD"` in the original Cloud Shell session. Use no keys
   from the application's code, VM SSH access or your own login.
4. For **alerts only**, follow the [four repository secrets and switch](README.md#setup).
   For **automatic launch**, keep both switches unset and use the environment
   below instead. Keep private material out of chat, issues, logs and git.
5. For launch only, repeat step 1 with a separate `SocraticBootstrap` group
   and `socratic-launch` user. First grant just the inventory permissions below.
   Repeat step 3 for a different signing key. Neither user may manage IAM,
   change subscriptions or read other credentials.

## Prerequisites for a launch

* Use a dedicated root child compartment named `SocraticBootstrap`. Verify
  there are no tag defaults or automation that add billable services. Prepare
  one private subnet there with public IPv4 assignment prohibited. The workflow
  never creates networking, internet or NAT gateways, added volumes or backups.
  Choose the exact platform image in OCI Compute after confirming the image
  license and Always Free eligibility. Keep the image and subnet OCIDs private.
* Review [Core IAM permissions](https://docs.oracle.com/en-us/iaas/Content/Identity/Reference/corepolicyreference.htm)
  and [compartment quotas](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas.htm)
  with the account administrator. The policy examples below are templates for
  the default domain and require validation in this tenancy. Confirm that
  checks cover **both** root and child, including stopped instances. Do not rely
  on a filtered inventory. Keep all conditions in each statement.

Inventory policy in root, restricted to the listed read operations

```text
Allow group SocraticBootstrap to read all-resources in tenancy where all {request.region='BOM', any {request.operation='ListRegionSubscriptions', request.operation='ListAvailabilityDomains', request.operation='ListCompartments', request.operation='ListInstances', request.operation='ListBootVolumes', request.operation='ListVolumes', request.operation='ListComputeCapacityReservations', request.operation='GetImage', request.operation='ListShapes', request.operation='GetSubnet'}}
```

After inspection, the following additional launch policy is for the **child**
only. Replace all three timestamps with the same UTC expiry no later than 23 hours
from review or the end of the UTC month, whichever comes first. Verify the
date condition and resource permissions in OCI before applying.

```text
Allow group SocraticBootstrap to manage instance-family in compartment SocraticBootstrap where all {request.region='BOM', request.operation='LaunchInstance', request.utc-timestamp before '<UTC_EXPIRY>'}
Allow group SocraticBootstrap to use volume-family in compartment SocraticBootstrap where all {request.region='BOM', request.operation='LaunchInstance', request.utc-timestamp before '<UTC_EXPIRY>'}
Allow group SocraticBootstrap to use virtual-network-family in compartment SocraticBootstrap where all {request.region='BOM', request.operation='LaunchInstance', request.utc-timestamp before '<UTC_EXPIRY>'}
```

The policy limits operation and location. **It does not enforce shape, volume
size, instance count or cost on its own.** Have the administrator enforce quotas
that exclude other compute shapes, cap A1 cores and memory at the reviewed
size and cap storage at 50 GB, and validate them before granting launch access.
If these restrictions cannot be enforced or a condition is unsupported, stay
with alerts. A stolen signing key can be used outside GitHub. Never broaden the
policy on a 403.

## Configure and inspect

1. Restrict repository write access. Protect `main` with trusted review for
   workflow and script changes. In [Settings → Environments](https://github.com/Ishan-K9868/socraticDev-final/settings/environments)
   create `oci-claim` and restrict deployments to **only the main branch**.
   Inspect all workflows that could access this environment. Never attach
   launch secrets to ordinary repository secrets. Keep Issues enabled.
2. Add these **environment secrets** directly in GitHub. Use the four values
   from the reporting identity for `OCI_WATCH_USER`, `OCI_WATCH_TENANCY`,
   `OCI_WATCH_AD`, `OCI_WATCH_PRIVATE_KEY`. Use the second user's OCID and
   PEM for `OCI_CLAIM_USER`, `OCI_CLAIM_PRIVATE_KEY`. PEMs must be multiline,
   unencrypted RSA, 2048 bits or larger. Revoke both from Oracle if exposed.
3. Generate a separate Ed25519 SSH key locally if needed. Keep its private
   half on your own device. Only the public key (first two fields of the
   `.pub` file) belongs in the following JSON. Set the last environment secret
   `OCI_CLAIM_PERMIT` after verifying all five answers. The placeholders and
   zeros deliberately prevent launch. Use whole units rounded down, a current
   UTC timestamp, and 1 or 2 as the maximum OCPUs. The confirmation value
   attests that all costs are zero even after the trial, with exclusive use
   and the restrictions above in force.

```json
{
  "confirmation": "MUMBAI_ALWAYS_FREE_ONLY",
  "reviewedAt": "YYYY-MM-DDTHH:MM:SSZ",
  "maxOcpus": 0,
  "ocpuHoursLeft": 0,
  "memoryGBHoursLeft": 0,
  "balancedGBLeft": 0,
  "compartment": "<dedicated child OCID>",
  "subnet": "<private subnet OCID>",
  "image": "<Ubuntu 24.04 ARM64 Oracle platform image OCID>",
  "sshPublicKey": "ssh-ed25519 <public key without comment>"
}
```

4. As owner, run **Actions → Mumbai A1 one-time bootstrap → Run workflow**
   on main with **Inspect** selected. The inspection calls OCI for inventory
   and capacity, even if no capacity is available. It never calls LaunchInstance.
   A skipped bootstrap job means the check did not run. If the check fails,
   review the cause, including policy and shape labels. No bypass is provided.
5. Only after a successful inspection and review of IAM restrictions, set
   [repository variables](https://github.com/Ishan-K9868/socraticDev-final/settings/variables/actions)
   `OCI_CLAIM_REVIEW` to the 64-character digest from the inspection step and
   `OCI_CLAIM_ENABLED` to `true` last. Leave `OCI_WATCH_ENABLED` unset. The
   digest binds this revision, both identities, region-specific AD and permit.
   Reinspect after any change. GitHub schedules are best effort.

## What happens next

At minutes 7, 22, 37 and 52 of each UTC hour, the job checks capacity, preferring 2 OCPUs / 12 GB
and allowing 1 OCPU / 6 GB. The one-day permit expires in under 23 hours or at the UTC
month boundary. Expiry blocks new requests and does **not** turn off an existing
VM. The job rejects missing, unknown or paid shape billing, nonempty or partial
inventory, other regions and unexpected images. A `LIMITED_FREE` shape also
requires the same explicit allowance review as an `ALWAYS_FREE` shape.

Before a launch request the bot opens one public issue mentioning the owner,
without credentials or resource IDs. The exact issue title is the attempt
marker. Keep it intact, including after failure. An accepted response updates
the issue. Acceptance does not prove the VM is running. The job checks even
closed markers and uses an OCI retry token. Any timeout or uncertain result
after creating the marker blocks further attempts. Do not delete or rename
it. Check OCI Instances and Boot Volumes before planning any manual recovery.

Disable the workflow and cancel pending runs, remove the enable and review
variables, revoke the launch API key and remove the launch policy immediately
on completion or expiry. Clear the environment secrets and revoke the reporting
key when no longer needed. Check billing and the instance state in OCI.
Stopping the workflow cannot cancel a request OCI has already received.

### Optional pre-permit diagnostics

In Mumbai Cloud Shell, run the reviewed inspect-targets.sh script using Bash.
Save its single JSON line privately as OCI_INSPECT_TARGETS in the oci-claim
environment. It contains resource identifiers only. With claims off, run
Read-only Mumbai inventory on main. The successful listing status step reports
NONE, null, omitted or skipped (no targets supplied). This checks the selected
November 5 Ubuntu build and subnet without producing a launch receipt.
An omitted listing always blocks launch. Explicit null requires the image OCID
from OCI_INSPECT_TARGETS, a null compartment, the exact November 5 platform
build, version, size and internal storage metadata checked in image.mjs.
This exception establishes identity only. It does not establish a price.

### Optional Free Tier trial consent

If the owner explicitly accepts promotional credit consumption on a non-upgraded
Free Tier account, use MUMBAI_FREE_TIER_PROMO_OK as the permit confirmation
instead of the zero-credit attestation. This accepts uncertainty about incidental
credit use during the trial. Keep the same eligible A1 configuration and verify
the remaining allowances, absence of other consumption and post-trial limits.
Never upgrade or grant paid alternatives. There is no automatic billing cutoff
in the script. The permit expiry limits launch attempts only.

This mode requires OCI_INSPECT_TARGETS in the protected environment.
Omit compartment, subnet and image from the permit to reuse those values.
Conflicting IDs are rejected. The review digest binds the resolved IDs and
consent. A change requires a new inspection before scheduled execution.
