// Independent scheduled Worker. No public HTTP entry point or OCI credentials.
const repo = 'https://api.github.com/repos/Ishan-K9868/socraticDev-final';
const workflow = '/actions/workflows/oci-claim.yml';
const marker = '[SocraticDev] One-time Mumbai bootstrap';
const minute = 60_000;

export async function tick(token, request = fetch, now = Date.now()) {
  if (!token) throw Error('Missing DISPATCH_TOKEN');
  async function api(path, body) {
    const response = await request(repo + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'User-Agent': 'SocraticDev-OCI-timer',
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      redirect: 'error', signal: AbortSignal.timeout(15000),
      body: body && JSON.stringify(body)
    });
    if (!response.ok) throw Error('GitHub timer request failed: ' + response.status);
    if (body) return;
    if (path.startsWith('/issues') && response.headers.get('link')?.includes('rel="next"'))
      throw Error('Incomplete launch history');
    return response.json();
  }
  const issues = await api('/issues?state=all&creator=github-actions%5Bbot%5D&per_page=100');
  if (!Array.isArray(issues)) throw Error('Missing launch history');
  if (issues.some(i => !i.pull_request && i.user?.login === 'github-actions[bot]' && i.title === marker))
    return 'Launch locked. Retire timer.';
  const data = await api(workflow + '/runs?branch=main&per_page=20');
  if (!Array.isArray(data.workflow_runs) || !data.workflow_runs.length)
    throw Error('Missing run history');
  // A recent manual run also suppresses the backup. Never compete with an active job.
  for (const run of data.workflow_runs) {
    const started = Date.parse(run.created_at);
    if (!Number.isFinite(started)) throw Error('Invalid run timestamp');
    if (run.status !== 'completed' || now - started < 25 * minute) return 'Recent or active run.';
  }
  await api(workflow + '/dispatches', { ref: 'main', inputs: { backup_poll: true } });
  return 'Requested one backup poll.';
}

export default {
  async scheduled(_event, env) {
    console.log(await tick(env.DISPATCH_TOKEN));
  }
};
