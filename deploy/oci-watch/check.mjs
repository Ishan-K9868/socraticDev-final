// One bounded poll. The only OCI operation this program signs is CreateComputeCapacityReport.
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const host = 'iaas.ap-mumbai-1.oraclecloud.com';
const path = '/20160918/computeCapacityReports';
const shape = 'VM.Standard.A1.Flex';

function credentials(env) {
  const { OCI_WATCH_TENANCY: tenancy, OCI_WATCH_USER: user,
    OCI_WATCH_AD: domain, OCI_WATCH_PRIVATE_KEY: pem } = env;
  if (!/^ocid1\.tenancy\.oc1\.\.[a-z0-9]+$/.test(tenancy) ||
      !/^ocid1\.user\.oc1\.\.[a-z0-9]+$/.test(user) ||
      !/^[a-z0-9]+:AP-MUMBAI-1-AD-\d+$/i.test(domain) || !pem) {
    throw new Error('Missing or invalid OCI_WATCH secrets. Check the Mumbai availability domain.');
  }
  let key;
  try {
    key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048) throw new Error();
  } catch {
    throw new Error('Expected an unencrypted RSA signing key of at least 2048 bits.');
  }
  // OCI uses the MD5 fingerprint of the public key for identification only.
  const der = createPublicKey(key).export({ type: 'spki', format: 'der' });
  const fingerprint = createHash('md5').update(der).digest('hex').match(/../g).join(':');
  return { tenancy, domain, key, keyId: [tenancy, user, fingerprint].join('/') };
}

async function report({ tenancy, domain, key, keyId }, ocpus, request) {
  const memoryInGBs = ocpus * 6;
  const body = JSON.stringify({
    compartmentId: tenancy,
    availabilityDomain: domain,
    shapeAvailabilities: [{ instanceShape: shape, instanceShapeConfig: { ocpus, memoryInGBs } }]
  });
  const headers = {
    date: new Date().toUTCString(),
    '(request-target)': 'post ' + path,
    host,
    'content-length': String(Buffer.byteLength(body)),
    'content-type': 'application/json',
    'x-content-sha256': createHash('sha256').update(body).digest('base64')
  };
  const names = Object.keys(headers);
  const canonical = names.map(name => name + ': ' + headers[name]).join('\n');
  const signature = sign('RSA-SHA256', Buffer.from(canonical), key).toString('base64');
  delete headers['(request-target)'];
  headers.authorization = `Signature version="1",keyId="${keyId}",algorithm="rsa-sha256",headers="${names.join(' ')}",signature="${signature}"`;

  let data;
  try {
    const response = await request('https://' + host + path, {
      method: 'POST', body, headers, redirect: 'error', signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    data = await response.json();
  } catch (error) {
    // Never print HTTP headers, response bodies or raw exceptions in public Actions logs.
    const status = /^HTTP \d{3}$/.test(error.message) ? error.message : 'network or JSON error';
    throw new Error('OCI capacity check failed (' + status + '). No automatic retry.');
  }
  const rows = data?.shapeAvailabilities;
  const row = rows?.[0];
  const config = row?.instanceShapeConfig;
  if (data?.availabilityDomain !== domain || !Array.isArray(rows) || rows.length !== 1 ||
      row?.instanceShape !== shape || config?.ocpus !== ocpus || config?.memoryInGBs !== memoryInGBs) {
    throw new Error('Unexpected OCI report. Check the domain and requested size.');
  }
  if (row.availabilityStatus === 'OUT_OF_HOST_CAPACITY') return false;
  if (row.availabilityStatus === 'AVAILABLE' && (row.availableCount == null ||
      (Number.isInteger(row.availableCount) && row.availableCount > 0))) return true;
  throw new Error('Unsupported or inconsistent OCI capacity status.');
}

export async function check(env, request = fetch) {
  const auth = credentials(env);
  for (const ocpus of [2, 1]) {
    if (await report(auth, ocpus, request)) return ocpus;
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const cpus = await check(process.env);
    console.log(cpus ? 'Capacity reported. No resources allocated.' : 'Both sizes out of capacity.');
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'cpus=' + cpus + '\n');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
