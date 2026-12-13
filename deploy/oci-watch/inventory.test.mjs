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
