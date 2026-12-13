import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';

export function credentials(env, prefix = 'OCI_WATCH') {
  const { OCI_WATCH_TENANCY: tenancy, OCI_WATCH_AD: domain } = env;
  const user = env[prefix + '_USER'];
  const pem = env[prefix + '_PRIVATE_KEY'];
  if (!/^ocid1\.tenancy\.oc1\.\.[a-z0-9]+$/.test(tenancy) ||
      !/^ocid1\.user\.oc1\.\.[a-z0-9]+$/.test(user) ||
      !/^[a-z0-9]+:AP-MUMBAI-1-AD-\d+$/i.test(domain) || !pem) {
    throw new Error('Missing or invalid OCI secrets. Check the Mumbai availability domain.');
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
  return { tenancy, domain, user, key, keyId: [tenancy, user, fingerprint].join('/') };
}

// Only fixed OCI hosts are used. Never follow redirects or print provider responses.
export async function signedRequest({ key, keyId }, request, path, options = {}) {
  const { identity = false, body, retryToken } = options;
  const host = options.service === 'usage' ? 'usageapi.ap-mumbai-1.oci.oraclecloud.com' :
    options.service === 'limits' ? 'limits.ap-mumbai-1.oci.oraclecloud.com' :
    identity ? 'identity.ap-mumbai-1.oci.oraclecloud.com' : 'iaas.ap-mumbai-1.oraclecloud.com';
  const method = body === undefined ? 'GET' : 'POST';
  const headers = {
    date: new Date().toUTCString(),
    '(request-target)': method.toLowerCase() + ' ' + path,
    host
  };
  if (body !== undefined) Object.assign(headers, {
    'content-length': String(Buffer.byteLength(body)),
    'content-type': 'application/json',
    'x-content-sha256': createHash('sha256').update(body).digest('base64')
  });
  const names = Object.keys(headers);
  const canonical = names.map(name => name + ': ' + headers[name]).join('\n');
  const signature = sign('RSA-SHA256', Buffer.from(canonical), key).toString('base64');
  delete headers['(request-target)'];
  headers.authorization = `Signature version="1",keyId="${keyId}",algorithm="rsa-sha256",headers="${names.join(' ')}",signature="${signature}"`;

  if (retryToken) headers['opc-retry-token'] = retryToken;
  try {
    const response = await request('https://' + host + path, {
      method, body, headers, redirect: 'error', signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return { data: await response.json(), next: response.headers.get('opc-next-page') };
  } catch (error) {
    const status = /^HTTP \d{3}$/.test(error?.message) ? error.message : 'network or JSON error';
    throw new Error('OCI request failed (' + status + '). No automatic retry.');
  }
}
