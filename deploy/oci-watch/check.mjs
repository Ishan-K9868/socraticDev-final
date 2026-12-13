// One bounded poll. The only OCI operation this program signs is CreateComputeCapacityReport.
import { credentials, signedRequest } from './sign.mjs';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const path = '/20160918/computeCapacityReports';
const shape = 'VM.Standard.A1.Flex';

async function report(auth, ocpus, request) {
  const { tenancy, domain } = auth;
  const memoryInGBs = ocpus * 6;
  const body = JSON.stringify({
    compartmentId: tenancy,
    availabilityDomain: domain,
    shapeAvailabilities: [{ instanceShape: shape, instanceShapeConfig: { ocpus, memoryInGBs } }]
  });
  const { data } = await signedRequest(auth, request, path, { body });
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

export async function checkOnce(env, request = fetch) {
  return report(credentials(env), 2, request);
}

export async function check(env, request = fetch, maxOcpus = 2) {
  const auth = credentials(env);
  for (const ocpus of (maxOcpus === 1 ? [1] : [2, 1])) {
    if (await report(auth, ocpus, request)) return ocpus;
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv[2] === '--once') {
      const available = await checkOnce(process.env);
      console.log(available ? 'OCI authenticated. Capacity reported.' : 'OCI authenticated. Out of capacity.');
    } else {
      const cpus = await check(process.env);
      console.log(cpus ? 'Capacity reported. No resources allocated.' : 'Both sizes out of capacity.');
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'cpus=' + cpus + '\n');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
