import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, verify } from 'node:crypto';
import { check, checkOnce } from './check.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = {
  OCI_WATCH_TENANCY: 'ocid1.tenancy.oc1..test',
  OCI_WATCH_USER: 'ocid1.user.oc1..test',
  OCI_WATCH_AD: 'test:AP-MUMBAI-1-AD-1',
  OCI_WATCH_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' })
};
const full = 'OUT_OF_HOST_CAPACITY';

function report(body, availabilityStatus) {
  const result = JSON.parse(body);
  Object.assign(result.shapeAvailabilities[0], { availabilityStatus });
  return result;
}

for (const [statuses, expected] of [
  [['AVAILABLE'], 2], [[full, 'AVAILABLE'], 1], [[full, full], 0]
]) {
  test('signed Mumbai reports only, ' + statuses.join(' then '), async () => {
    const calls = [];
    const result = await check(env, async (url, opts) => {
      calls.push({ url, ...opts });
      return Response.json(report(opts.body, statuses[calls.length - 1]));
    });
    assert.equal(result, expected);
    assert.equal(calls.length, statuses.length);
    calls.forEach(({ url, method, headers, redirect, body }, index) => {
      assert.equal(url, 'https://iaas.ap-mumbai-1.oraclecloud.com/20160918/computeCapacityReports');
      assert.equal(method, 'POST');
      assert.equal(redirect, 'error');
      const ocpus = 2 - index;
      assert.deepEqual(JSON.parse(body), {
        compartmentId: env.OCI_WATCH_TENANCY,
        availabilityDomain: env.OCI_WATCH_AD,
        shapeAvailabilities: [{
          instanceShape: 'VM.Standard.A1.Flex',
          instanceShapeConfig: { ocpus, memoryInGBs: ocpus * 6 }
        }]
      });
      const canonical = [
        'date: ' + headers.date,
        '(request-target): post /20160918/computeCapacityReports',
        'host: iaas.ap-mumbai-1.oraclecloud.com',
        'content-length: ' + Buffer.byteLength(body),
        'content-type: application/json',
        'x-content-sha256: ' + createHash('sha256').update(body).digest('base64')
      ].join('\n');
      const signature = headers.authorization.match(/signature="([^"]+)"/)[1];
      assert.ok(verify('RSA-SHA256', Buffer.from(canonical), publicKey, Buffer.from(signature, 'base64')));
    });
  });
}

test('invalid credentials and other regions never contact Oracle', async () => {
  let calls = 0;
  for (const change of [{ OCI_WATCH_AD: 'demo:AP-HYDERABAD-1-AD-1' },
    { OCI_WATCH_USER: '' }, { OCI_WATCH_PRIVATE_KEY: 'bad' }]) {
    await assert.rejects(check({ ...env, ...change }, () => calls++));
  }
  assert.equal(calls, 0);
});

test('no retry, fallback or logging of provider data on failures', async () => {
  for (const response of [
    () => { throw new Error('private detail'); },
    () => new Response('private detail', { status: 429 }),
    () => new Response('invalid JSON'),
    () => Response.json({}),
    body => Response.json(report(body, 'HARDWARE_NOT_SUPPORTED')),
    body => {
      const data = report(body, 'AVAILABLE');
      data.shapeAvailabilities[0].availableCount = 0;
      return Response.json(data);
    },
    body => {
      const data = report(body, 'AVAILABLE');
      data.shapeAvailabilities[0].instanceShapeConfig.ocpus = 4;
      return Response.json(data);
    }
  ]) {
    let calls = 0;
    await assert.rejects(check(env, async (_, { body }) => {
      calls++;
      return response(body);
    }), error => !error.message.includes('private detail'));
    assert.equal(calls, 1);
  }
});

test('one-time check never falls back, retries or launches', async () => {
  for (const status of [full, 'AVAILABLE']) {
    const calls = [];
    const available = await checkOnce(env, async (url, opts) => {
      calls.push([url, JSON.parse(opts.body).shapeAvailabilities[0].instanceShapeConfig]);
      return Response.json(report(opts.body, status));
    });
    assert.equal(available, status === 'AVAILABLE');
    assert.deepEqual(calls, [['https://iaas.ap-mumbai-1.oraclecloud.com/20160918/computeCapacityReports',
      { ocpus: 2, memoryInGBs: 12 }]]);
  }
});
