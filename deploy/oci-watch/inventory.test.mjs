import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectInventory } from './inventory.mjs';

const env = {
  OCI_WATCH_AD: 'test:AP-MUMBAI-1-AD-1', OCI_WATCH_TENANCY: 'ocid1.tenancy.oc1..test',
  OCI_WATCH_USER: 'ocid1.user.oc1..watch', OCI_CLAIM_USER: 'ocid1.user.oc1..claim',
  OCI_CLAIM_PRIVATE_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
    .export({ type: 'pkcs8', format: 'pem' })
};
const child = { name: 'SocraticBootstrap', lifecycleState: 'ACTIVE',
  compartmentId: env.OCI_WATCH_TENANCY, id: 'ocid1.compartment.oc1..test' };
function fixture(overrides = {}) {
  const data = {
    regionSubscriptions: [{ regionName: 'ap-mumbai-1', isHomeRegion: true, status: 'READY' }],
    availabilityDomains: [{ name: env.OCI_WATCH_AD }], compartments: [child],
    instances: [], bootVolumes: [], volumes: [], computeCapacityReservations: [], ...overrides
  };
  const calls = [];
  const request = async (url, opts) => {
    const u = new URL(url);
    calls.push([opts.method, u.pathname.split('/').pop(), u.searchParams.get('compartmentId')]);
    return Response.json(data[calls.at(-1)[1]]);
  };
  return { calls, request };
}
test('only signed GET inventory paths in root and child, without permit', async () => {
  const { calls, request } = fixture();
  await inspectInventory(env, request);
  assert.equal(calls.length, 11);
  assert.ok(calls.every(([method]) => method === 'GET'));
  for (const id of [child.compartmentId, child.id])
    assert.deepEqual(calls.filter(c => c[2] === id).slice(-4).map(c => c[1]),
      ['instances', 'bootVolumes', 'volumes', 'computeCapacityReservations']);
});
test('reject incomplete, denied, unexpected and occupied inventory', async () => {
  await assert.rejects(inspectInventory(env, async () => Response.json([], { headers: { 'opc-next-page': 'more' } })), /Incomplete/);
  await assert.rejects(inspectInventory(env, async () => new Response('sensitive', { status: 403 })), /HTTP 403/);
  await assert.rejects(inspectInventory(env, fixture({ compartments: [child, child] }).request), /compartment/);
  await assert.rejects(inspectInventory(env, fixture({ bootVolumes: [{}] }).request), /Existing resource/);
  await assert.rejects(inspectInventory({ ...env, OCI_CLAIM_USER: env.OCI_WATCH_USER }, fixture().request), /separation/);
});

const target = { compartment: child.id, image: 'ocid1.image.oc1.ap-mumbai-1.img', subnet: 'ocid1.subnet.oc1.ap-mumbai-1.net' };
const diagnostic = { ...env, OCI_INSPECT_TARGETS: JSON.stringify(target) };
const resources = {
  [target.subnet]: { id: target.subnet, compartmentId: child.id, lifecycleState: 'AVAILABLE',
    prohibitPublicIpOnVnic: true, displayName: 'SocraticPrivateSubnet', cidrBlock: '10.0.1.0/24' },
  [target.image]: { id: target.image, lifecycleState: 'AVAILABLE', compartmentId: null,
    displayName: 'Canonical-Ubuntu-24.04-aarch64-2026.11.05-0', operatingSystem: 'Canonical Ubuntu',
    operatingSystemVersion: '24.04', sizeInMBs: 47694, billableSizeInGBs: 3 },
  shapes: [{ shape: 'VM.Standard.A1.Flex', isFlexible: true, billingType: 'LIMITED_FREE' }]
};
test('read-only diagnostics distinguish missing, null and NONE listings', async () => {
  for (const [listingType, status] of [[undefined, 'omitted'], [null, 'null'], ['NONE', 'NONE']]) {
    const f = fixture({ ...resources, [target.image]: { ...resources[target.image], listingType } });
    assert.equal(await inspectInventory(diagnostic, f.request), status);
    assert.equal(f.calls.length, 14);
    assert.ok(f.calls.every(([method]) => method === 'GET'));
  }
});
test('reject untrusted metadata, public networks and malformed targets', async () => {
  for (const change of [{ listingType: 'COMMUNITY' }, { listingType: '' }, { compartmentId: child.id }, { billableSizeInGBs: 4 }])
    await assert.rejects(inspectInventory(diagnostic, fixture({ ...resources,
      [target.image]: { ...resources[target.image], ...change } }).request), /image metadata/);
  await assert.rejects(inspectInventory(diagnostic, fixture({ ...resources, shapes: [] }).request), /A1/);
  await assert.rejects(inspectInventory(diagnostic, fixture({ ...resources,
    [target.subnet]: { ...resources[target.subnet], prohibitPublicIpOnVnic: false } }).request), /subnet/);
  await assert.rejects(inspectInventory({ ...env, OCI_INSPECT_TARGETS: 'sensitive' }, fixture().request), /^Error: Invalid inspection JSON\.$/);
});
