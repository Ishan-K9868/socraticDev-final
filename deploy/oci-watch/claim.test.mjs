import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from './claim.mjs';

const key = () => generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
  .export({ type: 'pkcs8', format: 'pem' });
const watchKey = key(), launchKey = key();
const clock = () => new Date('2026-12-01T00:05:00Z');
const region = 'ap-mumbai-1';
const domain = 'test:AP-MUMBAI-1-AD-1';
const shape = 'VM.Standard.A1.Flex';

function fixture(overrides = {}) {
  const permit = {
    confirmation: 'MUMBAI_ALWAYS_FREE_ONLY', reviewedAt: '2026-12-01T00:00:00Z',
    maxOcpus: 2, ocpuHoursLeft: 1488, memoryGBHoursLeft: 8928, balancedGBLeft: 50,
    compartment: 'ocid1.compartment.oc1..test', subnet: 'ocid1.subnet.oc1.ap-mumbai-1.test',
    image: 'ocid1.image.oc1.ap-mumbai-1.test',
    sshPublicKey: 'ssh-ed25519 ' + Buffer.concat([
      Buffer.from('0000000b7373682d6564323535313900000020', 'hex'), Buffer.alloc(32, 3)
    ]).toString('base64'),
    ...overrides
  };
  const env = {
    OCI_CLAIM_PERMIT: JSON.stringify(permit), OCI_CLAIM_ENABLED: 'true', OCI_MODE: 'claim',
    OCI_WATCH_USER: 'ocid1.user.oc1..read', OCI_CLAIM_USER: 'ocid1.user.oc1..create',
    OCI_WATCH_PRIVATE_KEY: watchKey, OCI_CLAIM_PRIVATE_KEY: launchKey,
    OCI_WATCH_TENANCY: 'ocid1.tenancy.oc1..test', OCI_WATCH_AD: domain,
    GITHUB_REPOSITORY: 'Ishan-K9868/socraticDev-final', GITHUB_REF: 'refs/heads/main',
    GITHUB_EVENT_NAME: 'schedule', GITHUB_SHA: 'a'.repeat(40), GH_TOKEN: 'fake'
  };
  const db = {
    regionSubscriptions: [{ regionName: region, isHomeRegion: true, status: 'READY' }],
    availabilityDomains: [{ name: domain }],
    compartments: [{ id: permit.compartment, lifecycleState: 'ACTIVE' }],
    [permit.subnet]: { id: permit.subnet, compartmentId: permit.compartment,
      lifecycleState: 'AVAILABLE', prohibitPublicIpOnVnic: true },
    [permit.image]: { id: permit.image, lifecycleState: 'AVAILABLE', listingType: 'NONE',
      compartmentId: null, operatingSystem: 'Canonical Ubuntu', operatingSystemVersion: '24.04',
      displayName: 'Canonical-Ubuntu-24.04-Minimal-aarch64-2026.10.01-0', sizeInMBs: 47694 },
    shapes: [{ shape, billingType: 'LIMITED_FREE', isFlexible: true }],
    instances: [], volumes: [], bootVolumes: [], computeCapacityReservations: []
  };
  const calls = [], launches = [], issues = [];
  const state = { db, env, calls, launches, issues, permit, unavailable: [] };
  async function request(url, opts) {
    const { pathname, hostname } = new URL(url);
    const resource = pathname.split('/').pop();
    const body = opts.body && JSON.parse(opts.body);
    calls.push({ resource, hostname, ...opts });
    if (hostname === 'api.github.com') {
      if (opts.method === 'POST') {
        if (state.noLock) return new Response('', { status: 403 });
        issues.push({ ...body, number: 1, user: { login: 'github-actions[bot]' } });
        return Response.json(issues[0]);
      }
      if (opts.method === 'PATCH') issues[0].body = body.body;
      return Response.json(issues);
    }
    if (hostname === 'usageapi.ap-mumbai-1.oci.oraclecloud.com' && pathname === '/20200107/usage') {
      return Response.json({ items: state[body.queryType] ?? [] }, state.reportOptions);
    }
    if (hostname === 'limits.ap-mumbai-1.oci.oraclecloud.com' && resource === 'resourceAvailability') {
      const name = pathname.split('/').at(-2);
      const cap = name.includes('reservable') || name === 'backup-count' ? 0 :
        name === 'total-storage-gb' ? 50 : name.includes('memory') ? 12 : 2;
      return Response.json({ effectiveQuotaValue: cap, used: 0, available: cap, ...state.quota });
    }
    if (resource === 'computeCapacityReports') {
      const row = body.shapeAvailabilities[0];
      row.availabilityStatus = state.unavailable.includes(row.instanceShapeConfig.ocpus)
        ? 'OUT_OF_HOST_CAPACITY' : 'AVAILABLE';
      return Response.json(body);
    }
    if (opts.method === 'POST') {
      launches.push(body);
      if (state.lostResponse) throw new Error('private data');
      return Response.json({ ...body, id: 'ocid1.instance.oc1.ap-mumbai-1.fake', lifecycleState: 'PROVISIONING' });
    }
    const headers = state.page === resource ? { 'opc-next-page': 'another' } : {};
    return Response.json(db[resource], { headers });
  }
  state.run = () => run(env, request, state.clock ?? clock);
  state.review = async () => {
    const message = await run({ ...env, OCI_MODE: 'inspect' }, request, clock);
    env.OCI_CLAIM_REVIEW = message.split('OCI_CLAIM_REVIEW=')[1];
    assert.match(env.OCI_CLAIM_REVIEW, /^[0-9a-f]{64}$/);
    calls.length = 0;
  };
  return state;
}

for (const cpus of [2, 1]) {
  test('one locked private launch with ' + cpus + ' OCPU', async () => {
    const f = fixture();
    await f.review();
    if (cpus === 1) f.unavailable = [2];
    assert.match(await f.run(), /accepted/);
    assert.equal(f.launches.length, 1);
    for (const c of f.calls.filter(c => c.hostname !== 'api.github.com')) {
      const identity = ['regionSubscriptions', 'availabilityDomains', 'compartments'].includes(c.resource);
      assert.equal(c.hostname, identity ? 'identity.ap-mumbai-1.oci.oraclecloud.com' : 'iaas.ap-mumbai-1.oraclecloud.com');
      assert.equal(c.redirect, 'error');
      assert.ok(c.headers.authorization.includes(c.resource === 'computeCapacityReports'
        ? f.env.OCI_WATCH_USER : f.env.OCI_CLAIM_USER));
    }
    const vm = f.launches[0];
    assert.equal(vm.shape, shape);
    assert.deepEqual(vm.shapeConfig, { ocpus: cpus, memoryInGBs: cpus * 6 });
    assert.deepEqual(vm.createVnicDetails, { subnetId: f.permit.subnet, assignPublicIp: false, assignIpv6Ip: false });
    assert.deepEqual(vm.sourceDetails, { sourceType: 'image', imageId: f.permit.image,
      bootVolumeSizeInGBs: 50, bootVolumeVpusPerGB: 10 });
    const writes = f.calls.filter(c => c.method === 'POST' && c.resource !== 'computeCapacityReports');
    assert.deepEqual(writes.map(c => c.resource), ['issues', 'instances']);
    assert.match(writes[1].headers['opc-retry-token'], /^[a-f0-9]{64}$/);
    assert.match(writes[1].headers.authorization, /ocid1.user.oc1..create/);
    assert.doesNotMatch(JSON.stringify(f.issues), /ocid1|ssh-ed25519|PRIVATE KEY/);
    f.issues[0].state = 'closed';
    assert.match(await f.run(), /Locked/);
    assert.equal(f.launches.length, 1);
  });
}

test('inspection, unavailable capacity, and one-core ceiling', async () => {
  const f = fixture({ maxOcpus: 1 });
  f.env.OCI_MODE = 'inspect';
  await f.run();
  assert.equal(f.calls.filter(c => c.hostname === 'api.github.com').length, 0);
  await f.review();
  f.env.OCI_MODE = 'claim';
  f.unavailable = [1];
  assert.match(await f.run(), /No capacity/);
  assert.equal(f.issues.length + f.launches.length, 0);
});

test('uncertain request blocks retries even with an empty inventory', async () => {
  const f = fixture();
  await f.review();
  f.lostResponse = true;
  await assert.rejects(f.run(), /network or JSON/);
  assert.match(await f.run(), /Locked/);
  assert.equal(f.launches.length, 1);
});

test('bad permits stop before OCI requests or GitHub writes', async () => {
  for (const change of [{ ocpuHoursLeft: 1487 }, { memoryGBHoursLeft: 8927 }, { balancedGBLeft: 49 },
    { maxOcpus: 3 }, { reviewedAt: '2026-11-30T23:59:59Z' }, { reviewedAt: '2026-12-01T01:00:00Z' },
    { sshPublicKey: 'private' }, { confirmation: '' }, { subnet: 'other' }, { image: 'other' }]) {
    const f = fixture(change);
    await assert.rejects(f.run());
    assert.ok(f.calls.every(c => c.hostname === 'api.github.com' && c.method === 'GET'));
  }
  const f = fixture();
  f.clock = () => new Date('2026-12-01T23:01:00Z');
  await assert.rejects(f.run(), /expired/);
  assert.ok(f.calls.every(c => c.hostname === 'api.github.com' && c.method === 'GET'));
});

for (const [label, change] of Object.entries({
  'new revision': f => { f.env.GITHUB_SHA = 'b'.repeat(40); },
  'changed approval': f => { f.env.OCI_CLAIM_PERMIT = JSON.stringify({ ...f.permit, maxOcpus: 1 }); },
  'missing inspection': f => { delete f.env.OCI_CLAIM_REVIEW; },
  'same signing key': f => { f.env.OCI_CLAIM_PRIVATE_KEY = watchKey; },
  'disabled': f => { f.env.OCI_CLAIM_ENABLED = 'false'; },
  'manual': f => { f.env.GITHUB_EVENT_NAME = 'workflow_dispatch'; },
  'other branch': f => { f.env.GITHUB_REF = 'refs/heads/dev'; },
  'shared user': f => { f.env.OCI_CLAIM_USER = f.env.OCI_WATCH_USER; },
  'wrong home': f => { f.db.regionSubscriptions[0].isHomeRegion = false; },
  'partial inventory': f => { f.page = 'instances'; },
  'unknown compartment': f => { f.db.compartments.push({}); },
  'paid': f => { f.db.shapes[0].billingType = 'PAID'; },
  'unknown billing': f => { delete f.db.shapes[0].billingType; },
  'public subnet': f => { f.db[f.permit.subnet].prohibitPublicIpOnVnic = false; },
  'third party image': f => { f.db[f.permit.image].listingType = 'COMMUNITY'; },
  'null listing': f => { f.db[f.permit.image].listingType = null; },
  'missing listing': f => { delete f.db[f.permit.image].listingType; },
  'custom image': f => { f.db[f.permit.image].compartmentId = f.permit.compartment; },
  'stopped VM': f => { f.db.instances.push({ lifecycleState: 'STOPPED' }); },
  'existing disk': f => { f.db.volumes.push({}); },
  'boot volume': f => { f.db.bootVolumes.push({}); },
  'reservation': f => { f.db.computeCapacityReservations.push({}); },
  'failed guard': f => { f.noLock = true; }
})) {
  test('no launch on ' + label, async () => {
    const f = fixture();
    await f.review();
    change(f);
    await assert.rejects(f.run());
    assert.equal(f.launches.length, 0);
  });
}

function pinned() {
  const f = fixture();
  const { image, subnet, compartment, ...permit } = f.permit;
  f.env.OCI_INSPECT_TARGETS = JSON.stringify({ image, subnet, compartment });
  f.env.OCI_CLAIM_PERMIT = JSON.stringify({ ...permit, confirmation: 'MUMBAI_FREE_TIER_PROMO_OK' });
  Object.assign(f.db[image], {
    displayName: 'Canonical-Ubuntu-24.04-aarch64-2026.11.05-0',
    listingType: null, billableSizeInGBs: 3
  });
  return f;
}

test('verified null listing with protected targets and explicit promo consent', async () => {
  const f = pinned();
  await f.review();
  assert.equal(f.launches.length, 0);
  assert.match(await f.run(), /accepted/);
  assert.equal(f.launches[0].sourceDetails.imageId, f.permit.image);
  assert.equal(f.launches[0].createVnicDetails.subnetId, f.permit.subnet);
});

test('null listing fails closed on changed metadata, missing fields and changed targets', async () => {
  for (const change of [{ listingType: undefined }, { listingType: 'COMMUNITY' }, { listingType: 'PAID' },
    { compartmentId: 'custom' }, { sizeInMBs: 47693 }, { billableSizeInGBs: 4 }, { operatingSystemVersion: '24.04 Minimal' },
    { displayName: 'Canonical-Ubuntu-24.04-aarch64-2026.11.05-1' }, { id: 'another' }]) {
    const f = pinned();
    await f.review();
    Object.assign(f.db[f.permit.image], change);
    await assert.rejects(f.run(), /platform image/);
    assert.equal(f.launches.length + f.issues.length, 0);
  }
  for (const targets of [undefined, 'invalid', '{}', JSON.stringify({ ...fixture().permit, image: 'ocid1.image.oc1.ap-mumbai-1.changed' })]) {
    const f = pinned();
    await f.review();
    f.env.OCI_INSPECT_TARGETS = targets;
    await assert.rejects(f.run());
    assert.equal(f.launches.length + f.issues.length, 0);
  }
});

test('matching metadata alone cannot authorize a null listing', async () => {
  const f = pinned();
  delete f.env.OCI_INSPECT_TARGETS;
  f.env.OCI_CLAIM_PERMIT = JSON.stringify({ ...f.permit, inspectedId: f.permit.image });
  await assert.rejects(f.review(), /platform image/);
});

function persistent() {
  const f = pinned();
  f.env.OCI_UNATTENDED = 'true';
  f.env.OCI_CLAIM_ENABLED = 'unattended';
  return f;
}

test('unattended review survives app commits and month rollover, rechecks before fallback', async () => {
  const f = persistent();
  await f.review();
  f.env.GITHUB_SHA = 'b'.repeat(40);
  f.clock = () => new Date('2027-02-28T05:00:00Z');
  f.unavailable = [2, 1];
  assert.match(await f.run(), /No capacity/);
  assert.equal(f.issues.length, 0);
  assert.equal(f.calls.filter(c => c.resource === 'usage').length, 2);
  f.calls.length = 0;
  f.unavailable = [2];
  assert.match(await f.run(), /accepted/);
  assert.equal(f.launches[0].shapeConfig.ocpus, 1);
  assert.equal(f.calls.filter(c => c.resource === 'resourceAvailability' && c.method === 'GET').length, 8);
  const reports = f.calls.filter(c => c.resource === 'usage').map(c => JSON.parse(c.body));
  assert.deepEqual(reports.map(r => r.queryType), ['USAGE', 'COST']);
  assert.equal(reports[0].timeUsageStarted, '2027-02-01T00:00:00.000Z');
  assert.equal(reports[0].timeUsageEnded, '2027-03-01T00:00:00.000Z');
  f.calls.length = 0;
  assert.match(await f.run(), /Locked/);
  assert.equal(f.calls.length, 1);
});

for (const [reason, mutate] of Object.entries({
  'report permission denied': f => { f.reportOptions = { status: 403 }; },
  'partial billing': f => { f.reportOptions = { headers: { 'opc-next-page': 'more' } }; },
  'malformed billing': f => { f.COST = [{}]; },
  'cost': f => { f.COST = [{ service: 'Networking', computedAmount: 0.001 }]; },
  'earlier usage': f => { f.USAGE = [{ service: 'Compute', skuName: 'A1', computedQuantity: 1 }]; },
  'quota changed': f => { f.quota = { effectiveQuotaValue: 4 }; },
  'quota consumed': f => { f.quota = { used: 1 }; },
  'month boundary': f => { f.clock = () => new Date('2027-01-01T00:01:00Z'); },
  'old switch': f => { f.env.OCI_CLAIM_ENABLED = 'true'; },
  'changed permit': f => { f.env.OCI_CLAIM_PERMIT = JSON.stringify({ ...JSON.parse(f.env.OCI_CLAIM_PERMIT), maxOcpus: 1 }); }
})) {
  test('unattended stops before lock on ' + reason, async () => {
    const f = persistent();
    await f.review();
    mutate(f);
    await assert.rejects(f.run());
    assert.equal(f.launches.length + f.issues.length, 0);
  });
}

test('one-day approval cannot enable persistent launches', async () => {
  const f = pinned();
  await f.review();
  f.env.OCI_CLAIM_ENABLED = 'unattended';
  f.env.OCI_UNATTENDED = 'true';
  await assert.rejects(f.run(), /Inspect again/);
  assert.equal(f.launches.length + f.issues.length, 0);
});

async function backupFixture() {
  const f = persistent();
  await f.review();
  Object.assign(f.env, {
    GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_ACTOR: 'Ishan-K9868',
    GITHUB_RUN_ATTEMPT: '1', GITHUB_REF_PROTECTED: 'true',
    OCI_BACKUP_POLL: 'true', OCI_BACKUP_ENABLED: 'true'
  });
  return f;
}

test('missed schedule backup uses both sizes and shares the next cron lock', async () => {
  const f = await backupFixture();
  f.unavailable = [2, 1];
  assert.equal(await f.run(), 'No capacity available.');
  assert.equal(f.calls.filter(c => c.resource === 'computeCapacityReports').length, 2);
  assert.equal(f.issues.length, 0);
  f.unavailable = [2];
  assert.match(await f.run(), /accepted/);
  assert.equal(f.launches[0].shapeConfig.ocpus, 1);
  Object.assign(f.env, { GITHUB_EVENT_NAME: 'schedule', OCI_BACKUP_POLL: 'false' });
  assert.match(await f.run(), /Locked/);
  assert.equal(f.launches.length, 1);
});

test('backup dispatch fails closed before any OCI call', async () => {
  for (const overrides of [
    {OCI_BACKUP_ENABLED: ''}, {OCI_BACKUP_POLL: 'false'}, {GITHUB_ACTOR: 'other'},
    {GITHUB_RUN_ATTEMPT: '2'}, {GITHUB_REF_PROTECTED: 'false'}, {OCI_CLAIM_ENABLED: 'true'},
    {OCI_WATCH_ENABLED: 'true'}, {GITHUB_EVENT_NAME: 'push'}, {GITHUB_REF: 'refs/heads/other'}
  ]) {
    const f = await backupFixture();
    Object.assign(f.env, overrides);
    await assert.rejects(f.run(), /scheduling guard/);
    assert.equal(f.calls.length, 0);
  }
});
