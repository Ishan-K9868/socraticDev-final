import { pathToFileURL } from 'node:url';
import { credentials, signedRequest } from './sign.mjs';

// No permit, monitor key, GitHub token, capacity reports or launch code.
export async function inspectInventory(env, request = fetch) {
  const auth = credentials(env, 'OCI_CLAIM');
  const { tenancy, domain } = auth;
  if (!env.OCI_WATCH_USER || env.OCI_WATCH_USER === auth.user) throw new Error('Check identity separation.');
  async function list(resource, params, identity = false) {
    const query = params ? '?' + new URLSearchParams(params) : '';
    const { data, next } = await signedRequest(auth, request, '/20160918/' + resource + query, { identity });
    if (next || !Array.isArray(data)) throw new Error('Incomplete list.');
    return data;
  }
  const regions = await list('tenancies/' + tenancy + '/regionSubscriptions', null, true);
  if (regions.length !== 1 || regions[0].regionName !== 'ap-mumbai-1' ||
      regions[0].status !== 'READY' || regions[0].isHomeRegion !== true) throw new Error('Check home region.');
  const ads = await list('availabilityDomains', { compartmentId: tenancy }, true);
  if (ads.length !== 1 || ads[0].name !== domain) throw new Error('Check domain.');
  const children = await list('compartments', {
    compartmentId: tenancy, compartmentIdInSubtree: true, accessLevel: 'ANY'
  }, true);
  const child = children[0];
  if (children.length !== 1 || child.name !== 'SocraticBootstrap' || child.lifecycleState !== 'ACTIVE' ||
      child.compartmentId !== tenancy || !/^ocid1\.compartment\.oc1\.\.[a-z0-9]+$/.test(child.id))
    throw new Error('Check compartment tree.');
  for (const compartmentId of [tenancy, child.id]) {
    for (const name of ['instances', 'bootVolumes', 'volumes', 'computeCapacityReservations']) {
      const rows = await list(name, { compartmentId, availabilityDomain: domain });
      if (rows.length) throw new Error('Existing resource. Check inventory.');
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await inspectInventory(process.env);
    console.log('Mumbai identity and inventory checks passed. Billing and launch eligibility remain unverified.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
