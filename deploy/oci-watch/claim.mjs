// One private bootstrap VM only. No subnet creation, reservations, upgrades or paid fallback.
import { appendFileSync, readFileSync } from 'node:fs';
import { billingWindow, checkBilling, checkQuotas } from './eligibility.mjs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { credentials, signedRequest } from './sign.mjs';
import { matchesListing } from './image.mjs';
import { check } from './check.mjs';

const shape = 'VM.Standard.A1.Flex';
const region = 'ap-mumbai-1';
const repo = 'Ishan-K9868/socraticDev-final';
const title = '[SocraticDev] One-time Mumbai bootstrap';
const hour = 3600000;

function requireSafe(condition, message) {
  if (!condition) throw new Error(message);
}

// Bind persistent approval to execution code, independent of app-only commits.
function revision(env) {
  if (env.OCI_UNATTENDED !== 'true') return env.GITHUB_SHA;
  const hash = createHash('sha256').update('unattended-v1');
  for (const file of ['claim.mjs', 'eligibility.mjs', 'check.mjs', 'image.mjs', 'sign.mjs',
    '../../.github/workflows/oci-claim.yml']) {
    hash.update(file).update(createHash('sha256').update(readFileSync(new URL(file, import.meta.url))).digest());
  }
  return hash.digest('hex');
}

function permit(env, now) {
  let p;
  try { p = JSON.parse(env.OCI_CLAIM_PERMIT); } catch { throw new Error('Missing or invalid permit.'); }
  const reviewed = Date.parse(p?.reviewedAt);
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const promo = p?.confirmation === 'MUMBAI_FREE_TIER_PROMO_OK';
  const unattended = env.OCI_UNATTENDED === 'true';
  if (unattended) {
    requireSafe(promo, 'Unattended mode requires explicit trial consent.');
    billingWindow(now);
  }
  requireSafe((p?.confirmation === 'MUMBAI_ALWAYS_FREE_ONLY' || promo) &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(p.reviewedAt) &&
    reviewed <= now && (unattended || (now - reviewed < 23 * hour &&
    new Date(reviewed).getUTCMonth() === now.getUTCMonth() && end - now > 5 * 60000)),
    'Missing, future, expired or cross-month free-tier review.');
  requireSafe([1, 2].includes(p.maxOcpus), 'Invalid size ceiling.');
  // Persistent permits must cover a full 31-day month plus fresh usage checks.
  const hours = unattended ? 744 : Math.ceil((end - reviewed) / hour);
  const needed = p.maxOcpus * hours;
  for (const [value, minimum] of [[p.ocpuHoursLeft, needed], [p.memoryGBHoursLeft, needed * 6],
    [p.balancedGBLeft, 50]]) {
    requireSafe(Number.isSafeInteger(value) && value >= minimum, 'Insufficient verified free allowance.');
  }
  let targets;
  if (env.OCI_INSPECT_TARGETS || promo) {
    try { targets = JSON.parse(env.OCI_INSPECT_TARGETS); } catch { throw new Error('Invalid inspection targets.'); }
    for (const field of ['compartment', 'subnet', 'image']) {
      requireSafe(typeof targets?.[field] === 'string' && !(field in p && p[field] !== targets[field]),
        'Permit conflicts with protected inspection targets.');
      p[field] = targets[field];
    }
  }
  requireSafe(/^ocid1\.compartment\.oc1\.\.[a-z0-9]+$/.test(p.compartment) &&
    /^ocid1\.subnet\.oc1\.ap-mumbai-1\.[a-z0-9]+$/.test(p.subnet) &&
    /^ocid1\.image\.oc1\.ap-mumbai-1\.[a-z0-9]+$/.test(p.image), 'Invalid or non-Mumbai resource selection.');
  const key = p.sshPublicKey;
  requireSafe(typeof key === 'string' && /^ssh-ed25519 [A-Za-z0-9+/]{68}$/.test(key) &&
    Buffer.from(key.slice(12), 'base64').subarray(0, 19).equals(
      Buffer.from('0000000b7373682d6564323535313900000020', 'hex')), 'Expected an Ed25519 public key without a comment.');
  return { ...p, inspectedId: targets?.image };
}

async function inventory(auth, p, request) {
  const { tenancy, domain } = auth;
  async function get(resource, params = {}, identity = false) {
    const query = new URLSearchParams(params).toString();
    const path = '/20160918/' + resource + (query ? '?' + query : '');
    const { data, next } = await signedRequest(auth, request, path, { identity });
    // The target is a new, otherwise empty tenancy. A partial result cannot prove eligibility.
    requireSafe(!next && data != null, 'Incomplete OCI inventory. Launch blocked.');
    return data;
  }
  const regions = await get('tenancies/' + tenancy + '/regionSubscriptions', {}, true);
  requireSafe(Array.isArray(regions) && regions.length === 1 && regions[0].regionName === region &&
    regions[0].isHomeRegion === true && regions[0].status === 'READY', 'Expected only the Mumbai home region.');
  const ads = await get('availabilityDomains', { compartmentId: tenancy }, true);
  requireSafe(Array.isArray(ads) && ads.length === 1 && ads[0].name === domain, 'Unexpected availability domains.');
  const compartments = await get('compartments', {
    compartmentId: tenancy, compartmentIdInSubtree: true, accessLevel: 'ANY'
  }, true);
  requireSafe(Array.isArray(compartments) && compartments.length === 1 &&
    compartments[0].id === p.compartment && compartments[0].lifecycleState === 'ACTIVE',
    'Expected a dedicated compartment and no siblings or children.');
  const subnet = await get('subnets/' + p.subnet);
  requireSafe(subnet.id === p.subnet && subnet.compartmentId === p.compartment &&
    subnet.lifecycleState === 'AVAILABLE' && subnet.prohibitPublicIpOnVnic === true &&
    (subnet.availabilityDomain == null || subnet.availabilityDomain === domain),
    'Expected an existing private subnet in the target compartment.');
  const image = await get('images/' + p.image);
  requireSafe(image.id === p.image && image.lifecycleState === 'AVAILABLE' &&
    image.compartmentId === null && matchesListing(image, p.inspectedId) &&
    image.operatingSystem === 'Canonical Ubuntu' && /^24\.04( Minimal)?( aarch64)?$/.test(image.operatingSystemVersion) &&
    /^Canonical-Ubuntu-24\.04(-Minimal)?-aarch64-[0-9.-]+$/.test(image.displayName) &&
    Number.isSafeInteger(image.sizeInMBs) && image.sizeInMBs > 0 && image.sizeInMBs <= 51200,
    'Expected a compatible Ubuntu 24.04 ARM64 platform image.');
  const shapes = await get('shapes', {
    compartmentId: p.compartment, availabilityDomain: domain, imageId: p.image
  });
  const options = Array.isArray(shapes) && shapes.filter(s => s.shape === shape);
  requireSafe(options.length === 1 && options[0].isFlexible === true &&
    ['ALWAYS_FREE', 'LIMITED_FREE'].includes(options[0].billingType),
    'Missing, incompatible or paid A1 shape.');
  // No state filters. A stopped VM or unattached disk must also block a launch.
  for (const compartmentId of [tenancy, p.compartment]) {
    for (const resource of ['instances', 'bootVolumes', 'volumes', 'computeCapacityReservations']) {
      const rows = await get(resource, { compartmentId, availabilityDomain: domain });
      requireSafe(Array.isArray(rows) && rows.length === 0, 'Existing compute, storage or reservation. Launch blocked.');
    }
  }
}

function launchBody(p, availabilityDomain, ocpus) {
  return JSON.stringify({
    displayName: 'socraticdev-bootstrap', compartmentId: p.compartment, availabilityDomain,
    shape, shapeConfig: { ocpus, memoryInGBs: 6 * ocpus },
    sourceDetails: { sourceType: 'image', imageId: p.image, bootVolumeSizeInGBs: 50, bootVolumeVpusPerGB: 10 },
    createVnicDetails: { subnetId: p.subnet, assignPublicIp: false, assignIpv6Ip: false },
    metadata: { ssh_authorized_keys: p.sshPublicKey },
    instanceOptions: { areLegacyImdsEndpointsDisabled: true },
    agentConfig: { areAllPluginsDisabled: true }
  });
}

// Write a durable marker BEFORE sending the one non-repeatable request. A closed
// issue still counts. Network errors, cancellations and ambiguous responses require review.
function githubLock(token, request) {
  const root = 'https://api.github.com/repos/' + repo + '/issues';
  async function api(path, method = 'GET', body) {
    const response = await request(root + path, {
      method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json',
        'user-agent': 'SocraticDev-OCI-watch' },
      body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error('Cannot verify or persist one-time guard.');
    return { data: await response.json(), more: response.headers.get('link')?.includes('rel="next"') };
  }
  return {
    async exists() {
      const { data, more } = await api('?state=all&creator=github-actions%5Bbot%5D&per_page=100');
      requireSafe(Array.isArray(data) && !more, 'Incomplete attempt history.');
      return data.some(issue => !issue.pull_request && issue.user?.login === 'github-actions[bot]' &&
        issue.title === title);
    },
    async acquire() {
      const { data } = await api('', 'POST', { title, body:
        '@Ishan-K9868 One launch attempt is locked. Check OCI Instances before taking any further action. Closing this issue does not rearm the job.' });
      requireSafe(Number.isSafeInteger(data?.number) && data.number > 0 && data.title === title &&
        data.user?.login === 'github-actions[bot]', 'Unverified attempt marker.');
      return data.number;
    },
    async accepted(number, cpus) {
      await api('/' + number, 'PATCH', { body:
        `@Ishan-K9868 Oracle accepted one private Mumbai A1 request (${cpus} OCPU / ${cpus * 6} GB). Verify the instance reaches RUNNING and check billing. Revoke the launch key. Further attempts are locked.` });
    }
  };
}

export async function run(env, request = fetch, clock = () => new Date()) {
  const unattended = env.OCI_UNATTENDED === 'true';
  const live = env.OCI_MODE === 'claim';
  requireSafe(live || env.OCI_MODE === 'inspect', 'Unknown mode.');
  const auth = credentials(env, 'OCI_CLAIM');
  requireSafe(auth.user !== env.OCI_WATCH_USER, 'Use separate monitor and launch users.');
  requireSafe(/^[0-9a-f]{40}$/.test(env.GITHUB_SHA), 'Missing workflow revision.');
  const lock = githubLock(env.GH_TOKEN, request);
  if (live) {
    // Only an explicit owner dispatch can supplement cron. Normal manual
    // inspections remain read-only. Both paths use the same review and lock.
    const backup = env.GITHUB_EVENT_NAME === 'workflow_dispatch' &&
      env.OCI_BACKUP_POLL === 'true' && env.OCI_BACKUP_ENABLED === 'true' && unattended &&
      env.GITHUB_ACTOR === repo.split('/')[0] && env.GITHUB_RUN_ATTEMPT === '1' &&
      env.GITHUB_REF_PROTECTED === 'true';
    requireSafe(env.OCI_CLAIM_ENABLED === (unattended ? 'unattended' : 'true') && env.OCI_WATCH_ENABLED !== 'true' &&
      env.GITHUB_REPOSITORY === repo && env.GITHUB_REF === 'refs/heads/main' &&
      (env.GITHUB_EVENT_NAME === 'schedule' || backup) && env.GH_TOKEN, 'Live scheduling guard failed.');
    if (await lock.exists()) return 'Locked by a prior attempt. No OCI requests.';
  }
  const p = permit(env, clock());
  const monitor = credentials(env);
  requireSafe(monitor.keyId.split('/').at(-1) !== auth.keyId.split('/').at(-1),
    'Separate key pairs are required.');
  // Public commitment, not a credential. Only a trusted maintainer can set this variable.
  const receipt = createHash('sha256').update(JSON.stringify([
    revision(env), auth.keyId, monitor.keyId, auth.domain, p
  ])).digest('hex');
  const window = unattended && billingWindow(clock());
  async function verify(cpus) {
    await inventory(auth, p, request);
    if (unattended) {
      await checkQuotas(auth, request, p.compartment, cpus);
      await checkBilling(auth, request, window);
      requireSafe(billingWindow(clock()).timeUsageEnded === window.timeUsageEnded,
        'UTC day changed during checks.');
    }
  }
  if (live) {
    requireSafe(receipt === env.OCI_CLAIM_REVIEW, 'Inspect again after changes.');
    const cpus = await check(env, request, p.maxOcpus);
    if (!cpus) {
      if (unattended) await checkBilling(auth, request, window);
      return 'No capacity available.';
    }
    await verify(cpus);
    if (await lock.exists()) return 'Locked by a prior attempt.';
    const number = await lock.acquire();
    const finalTime = clock();
    permit(env, finalTime);
    if (unattended) requireSafe(billingWindow(finalTime).timeUsageEnded === window.timeUsageEnded,
      'UTC day changed after locking.');
    const body = launchBody(p, auth.domain, cpus);
    const retryToken = createHash('sha256').update('socraticdev-bootstrap-v1:' + auth.tenancy).digest('hex');
    const { data } = await signedRequest(auth, request, '/20160918/instances', { body, retryToken });
    requireSafe(data?.id?.startsWith('ocid1.instance.oc1.ap-mumbai-1.') &&
      data.compartmentId === p.compartment && data.shape === shape &&
      data.shapeConfig?.ocpus === cpus && data.shapeConfig.memoryInGBs === cpus * 6 &&
      ['PROVISIONING', 'RUNNING', 'STARTING'].includes(data.lifecycleState),
      'Uncertain launch result. Inspect the account manually.');
    await lock.accepted(number, cpus);
    return 'Launch accepted. No more attempts permitted.';
  }
  await verify(p.maxOcpus);
  await check(env, request, p.maxOcpus);
  return 'Inspection passed. No launch attempted. OCI_CLAIM_REVIEW=' + receipt;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await run(process.env);
    console.log(result);
    if (process.env.OCI_MODE === 'claim' && process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY,
        '### Mumbai A1 · ' + (process.env.GITHUB_EVENT_NAME === 'schedule' ? 'Scheduled' : 'Backup') +
        ' poll\n\n' + new Date().toISOString() + ' · ' + result + '\n');
    }
    const digest = result.match(/OCI_CLAIM_REVIEW=([a-f0-9]{64})$/)?.[1];
    if (digest && process.env.GITHUB_STEP_SUMMARY) {
      const mode = process.env.OCI_UNATTENDED === 'true' ? 'Unattended' : 'One-day';
      appendFileSync(process.env.GITHUB_STEP_SUMMARY,
        '### ' + mode + ' inspection passed. No launch attempted.\n\nOCI_CLAIM_REVIEW\n\n~~~\n' + digest + '\n~~~\n');
    }
  }
  catch (error) {
    // Public logs must never contain provider payloads or credentials.
    console.error('Check blocked or incomplete. Review OCI and issue history before retrying.');
    if (error instanceof Error && error.name === 'Error' && /^[A-Za-z0-9 .(),-]{1,100}$/.test(error.message)) {
      console.error(error.message);
    }
    process.exitCode = 1;
  }
}
