import test from 'node:test';
import assert from 'node:assert/strict';
import { tick } from './worker.mjs';

const now = Date.parse('2026-12-14T11:41:00Z');
function timer({age = 720, status = 'completed', issues = [], error = false, missing = false} = {}) {
  const posts = [];
  async function request(url, options) {
    assert.equal(new URL(url).hostname, 'api.github.com');
    assert.equal(options.redirect, 'error');
    if (url.includes('/issues?')) return Response.json(issues);
    if (url.includes('/runs?')) {
      if (error) return new Response('', {status: 403});
      const run = {status, created_at: new Date(now-age*60000).toISOString()};
      return Response.json({workflow_runs: missing ? [] : [run]});
    }
    assert.ok(url.endsWith('/actions/workflows/oci-claim.yml/dispatches'));
    assert.equal(options.method, 'POST');
    posts.push(JSON.parse(options.body));
    return new Response(null, {status: 204});
  }
  return {posts, run: () => tick('fake', request, now)};
}
test('long schedule gap requests one explicit main poll without OCI data', async () => {
  const t = timer();
  await t.run();
  assert.deepEqual(t.posts, [{ref:'main', inputs:{backup_poll:true}}]);
});
test('no duplicate when recent, pending, running or already locked', async () => {
  const marker = {user:{login:'github-actions[bot]'}, state:'closed', title:'[SocraticDev] One-time Mumbai bootstrap'};
  for (const fixture of [{age:24}, {status:'queued'}, {status:'in_progress'}, {issues:[marker]}]) {
    const t = timer(fixture);
    await t.run();
    assert.equal(t.posts.length, 0);
  }
});
test('missing history or failed API never dispatches', async () => {
  for (const fixture of [{error:true}, {missing:true}]) {
    const t = timer(fixture);
    await assert.rejects(t.run());
    assert.equal(t.posts.length, 0);
  }
});
