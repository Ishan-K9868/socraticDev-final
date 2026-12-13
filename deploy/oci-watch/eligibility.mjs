// Dedicated Mumbai tenancy only. Usage data may lag, so also require an empty
// inventory and the verified compartment quotas immediately before launch.
import { signedRequest } from './sign.mjs';

export function billingWindow(now) {
  const year = now.getUTCFullYear(), month = now.getUTCMonth();
  const end = Date.UTC(year, month + 1, 1);
  if (end - now <= 5 * 60000 || now - Date.UTC(year, month, 1) < 5 * 60000)
    throw new Error('Wait for the next UTC billing window.');
  return {
    timeUsageStarted: new Date(Date.UTC(year, month, 1)).toISOString(),
    timeUsageEnded: new Date(Date.UTC(year, month, now.getUTCDate() + 1)).toISOString()
  };
}

export async function checkBilling(auth, request, window) {
  for (const queryType of ['USAGE', 'COST']) {
    // OCI implements this read-only report as POST.
    const body = JSON.stringify({ tenantId: auth.tenancy, ...window, granularity: 'DAILY',
      queryType, isAggregateByTime: true, groupBy: ['service', 'skuName', 'unit'] });
    const { data, next } = await signedRequest(auth, request, '/20200107/usage', { body, service: 'usage' });
    if (next || !Array.isArray(data?.items)) throw new Error('Incomplete billing report.');
    for (const row of data.items) {
      const value = queryType === 'USAGE' ? row?.computedQuantity : row?.computedAmount;
      if (!Number.isFinite(value) || typeof row.service !== 'string' || !row.service.trim())
        throw new Error('Unknown billing record.');
      if (value === 0) continue;
      // Refuse any cost or prior relevant consumption, including credits and
      // adjustments. Never infer spend from a promotional balance.
      if (queryType === 'COST' || !row.skuName ||
          /compute|ampere|\ba1\b|ocpu|block|boot|volume|reservation/i.test(row.service + ' ' + row.skuName))
        throw new Error('Reported usage or cost requires review.');
    }
  }
}

const limits = [
  ['compute', 'standard-a1-core-count', 2],
  ['compute', 'standard-a1-memory-count', 12],
  ['compute', 'standard-a1-core-regional-count', 2, true],
  ['compute', 'standard-a1-memory-regional-count', 12, true],
  ['block-storage', 'total-storage-gb', 50],
  ['block-storage', 'backup-count', 0, true],
  ['compute', 'standard-a1-core-count-reservable', 0],
  ['compute', 'standard-a1-memory-count-reservable', 0]
];

export async function checkQuotas(auth, request, compartmentId, cpus) {
  for (const [service, name, cap, regional] of limits) {
    const query = new URLSearchParams({ compartmentId });
    if (!regional) query.set('availabilityDomain', auth.domain);
    const path = '/20190729/services/' + service + '/limits/' + name + '/resourceAvailability?' + query;
    const { data, next } = await signedRequest(auth, request, path, { service: 'limits' });
    const minimum = cap === 2 || cap === 12 ? cap * cpus / 2 : cap;
    if (next || data?.effectiveQuotaValue !== cap || data.used !== 0 ||
        !Number.isFinite(data.available) || data.available < minimum || data.available > cap)
      throw new Error('Unexpected effective quota or usage.');
  }
}
