import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { credentials, signedRequest } from './sign.mjs';

// No permit, monitor key, GitHub token, capacity reports or launch code.
export async function inspectInventory(env, request = fetch) {
  const auth = credentials(env, 'OCI_CLAIM');
  const { tenancy, domain } = auth;
  if (!env.OCI_WATCH_USER || env.OCI_WATCH_USER === auth.user) throw new Error('Check identity separation.');
  async function get(resource, params, identity = false) {
    const query = params ? '?' + new URLSearchParams(params) : '';
    const { data, next } = await signedRequest(auth, request, '/20160918/' + resource + query, { identity });
    if (next || !data) throw new Error('Incomplete response.');
    return data;
  }
  async function list(...args) {
    const data = await get(...args);
    if (!Array.isArray(data)) throw new Error('Incomplete list.');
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
  if (!env.OCI_INSPECT_TARGETS) return 'skipped';
  let target;
  try { target = JSON.parse(env.OCI_INSPECT_TARGETS); }
  catch { throw new Error('Invalid inspection JSON.'); }
  if (target?.compartment !== child.id ||
      typeof target.image !== 'string' || !/^ocid1\.image\.oc1\.ap-mumbai-1\.[a-z0-9]+$/.test(target.image) ||
      typeof target.subnet !== 'string' || !/^ocid1\.subnet\.oc1\.ap-mumbai-1\.[a-z0-9]+$/.test(target.subnet))
    throw new Error('Invalid Mumbai inspection targets.');
  const net = await get('subnets/' + target.subnet);
  if (net.id !== target.subnet || net.compartmentId !== child.id || net.lifecycleState !== 'AVAILABLE' ||
      net.prohibitPublicIpOnVnic !== true || net.availabilityDomain != null ||
      net.displayName !== 'SocraticPrivateSubnet' || net.cidrBlock !== '10.0.1.0/24')
    throw new Error('Unexpected private subnet.');
  const image = await get('images/' + target.image);
  if (image.id !== target.image || image.compartmentId !== null || image.lifecycleState !== 'AVAILABLE' ||
      image.displayName !== 'Canonical-Ubuntu-24.04-aarch64-2026.11.05-0' ||
      image.operatingSystem !== 'Canonical Ubuntu' || image.operatingSystemVersion !== '24.04' ||
      image.sizeInMBs !== 47694 || image.billableSizeInGBs !== 3 ||
      (image.listingType != null && image.listingType !== 'NONE'))
    throw new Error('Unexpected image metadata.');
  const shapes = await list('shapes', { compartmentId: child.id, availabilityDomain: domain, imageId: image.id });
  const a1 = shapes.filter(s => s.shape === 'VM.Standard.A1.Flex');
  if (a1.length !== 1 || !['ALWAYS_FREE', 'LIMITED_FREE'].includes(a1[0].billingType) || a1[0].isFlexible !== true)
    throw new Error('Unexpected A1 compatibility or billing type.');
  // Diagnostic only. No receipt or authorization for the launch workflow.
  return !Object.hasOwn(image, 'listingType') ? 'omitted' : image.listingType === null ? 'null' : 'NONE';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const listing = await inspectInventory(process.env);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'listing=' + listing + '\n');
    console.log('Mumbai identity and inventory checks passed. Billing and launch eligibility remain unverified.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
