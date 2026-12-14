// node --experimental-strip-types --test --test-isolation=none e2e/architect.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {
    baseline,
    chain,
    simulate,
    validate,
    connectionIssue,
    bill,
    ticks,
} from '../src/features/architect/model.ts';
import { course, suites, levels, levelOf } from '../src/features/architect/course.ts';

const lesson = (id) => course.find((l) => l.id === id);
function checkFlow(r) {
    assert.equal(r.frames.length, ticks);
    let pending = 0,
        finished = 0,
        lost = 0;
    for (const f of r.frames) {
        assert.equal(f.incoming + pending, f.finished + f.dropped + f.pending);
        for (const n of [f.finished, f.dropped, f.pending, f.latency]) assert.ok(n >= 0 && Number.isInteger(n));
        pending = f.pending;
        finished += f.finished;
        lost += f.dropped;
    }
    assert.equal(finished, r.delivered);
    assert.equal(lost, r.lost);
    assert.equal(pending, r.pending);
    assert.equal(finished + pending + lost, r.total);
    assert.equal(r.pass, r.stars === 3);
}

test('distinct missions and guided suites across all levels', () => {
    assert.equal(new Set(course.map((l) => l.id)).size, 36);
    for (const level of levels) assert.equal(suites.filter((s) => levelOf(s) === level).length, 3);
    for (const s of suites) {
        assert.equal(s.lessons.length, 3);
        assert.equal(s.steps.length, 3);
        assert.ok(s.primer && s.trap && s.math && s.check[4]);
        assert.ok([0, 1].includes(s.check[3]));
    }
});

for (const l of course)
    test(l.title + ' requires work, then clears with the guide', () => {
        assert.ok(l.brief && l.hint && l.takeaway);
        const starter = chain(l.starter);
        if (!validate(starter, l.work)) {
            const failure = simulate(starter, l.work);
            assert.equal(failure.pass, false);
            checkFlow(failure);
        }
        const r = simulate(chain(l.example), l.work);
        checkFlow(r);
        assert.equal(r.pass, true, r.advice);
        assert.deepEqual(simulate(chain(l.example), l.work), r);
    });
test('unfinished paths and invalid combinations cannot run', () => {
    const d = chain({ app: 1, db: 1 });
    assert.ok(connectionIssue('db', 'app'));
    assert.ok(connectionIssue('app', 'app'));
    assert.ok(connectionIssue('app', 'lb'));
    assert.throws(() => simulate({ ...d, links: [['client', 'app']] }, baseline), /Connect/);
    for (const extra of [
        { db: 3 },
        { app: -1 },
        { app: 9 },
        { shard: 1 },
        { files: 1 },
        { queue: 1 },
        { worker: 1 },
        { replica: 1 },
        { cache: 1 },
        { cdn: 1 },
        { queue: 1, worker: 1 },
    ])
        assert.throws(() => simulate(chain({ ...d.pools, ...extra }), baseline));
});
test('alternative designs earn credit, unused units still cost money', () => {
    const d = chain({ lb: 1, app: 2, db: 1 });
    assert.equal(bill(d), 40);
    const r = simulate(d, { ...baseline, budget: 40 });
    assert.ok(r.pass);
    assert.equal(simulate(d, baseline).stars, 2);
    assert.equal(bill(chain({ shard: 3, db: 2 })), 96);
});
test('peak failure, recovery and standby', () => {
    const { work, starter, example } = lesson('ledger');
    const outage = simulate(chain(starter), work);
    assert.equal(outage.critical, 8);
    assert.equal(outage.lost, 8 * work.traffic[1]);
    assert.equal(outage.frames[16].meters.db.offline, false);
    assert.equal(simulate(chain(example), work).frames[8].meters.db.capacity, 140);
});
test('the queue admits before draining and pending jobs count against delivery', () => {
    const { work, example } = lesson('paused');
    const r = simulate(chain(example), work);
    assert.equal(r.frames[15].pending, 960);
    assert.equal(r.frames[16].pending, 830);
    const slow = simulate(chain({ ...example, worker: 1 }), work);
    checkFlow(slow);
    assert.equal(slow.pending, 560);
    assert.equal(slow.lost, 0);
    assert.equal(slow.pass, false);
    const overflow = simulate(chain({ ...example, queue: 3 }), work);
    assert.equal(overflow.lost, 90);
    checkFlow(overflow);
});
test('p95 is weighted across replies, not the slowest sample', () => {
    const { work, example } = lesson('clips');
    const r = simulate(chain(example), work);
    assert.equal(r.latency, 8);
    assert.ok(r.frames[8].latency > work.latency);
});
test('gateway only removes unwanted load and cache hits happen after the app', () => {
    for (const id of ['duplicates', 'short', 'bypass', 'cold', 'catalog', 'orbital', 'stadium']) {
        const { work, example } = lesson(id);
        for (const incident of ['none', 'zone', 'cold', 'workers', 'edge']) {
            const r = simulate(chain(example), { ...work, traffic: [110, 1400, 300], incident });
            checkFlow(r);
        }
    }
    const { work, example } = lesson('short');
    const peak = simulate(chain(example), work).frames[8].meters;
    assert.equal(peak.app.input, 200);
    assert.equal(peak.cache.saved, 150);
    assert.equal(peak.db.input, 50);
    const gate = lesson('duplicates');
    const r = simulate(chain(gate.example), gate.work);
    assert.equal(r.frames[8].meters.gate.saved, 180);
    assert.equal(r.frames[8].meters.app.input, 90);
});
