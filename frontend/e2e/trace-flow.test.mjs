// node --experimental-strip-types --test --test-isolation=none e2e/trace-flow.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFlow } from '../src/features/visualizer/flow.ts';

function event(line, variables = {}, options = {}) {
    return {
        line,
        variables,
        callStack: ['main'],
        action: 'execute',
        description: 'Execute statement',
        ...options,
    };
}

test('recursive frames retain the right operands and receive only completed calls', () => {
    const source = 'print(product(4))\nif k <= 2: return k\nreturn k * product(k - 2)';
    const outer = ['main', 'product'];
    const inner = [...outer, 'product'];
    const steps = [
        event(1),
        event(2, { k: '4' }, { callStack: outer, action: 'call' }),
        event(3, { k: '4' }, { callStack: outer }),
        event(2, { k: '2' }, { callStack: inner, action: 'call' }),
        event(2, { k: '2' }, { callStack: inner, action: 'return', returnValue: '2' }),
        event(3, { k: '4' }, { callStack: outer, action: 'return', returnValue: '8' }),
        event(1, {}, { output: '8\n' }),
    ];
    const flow = buildFlow({ steps, finalOutput: '8\n' }, source);
    assert.equal(flow[2].phase, 'Evaluate');
    assert.equal(flow[2].result, undefined);
    assert.equal(flow[3].frames[1].waiting, '4 × product(k=2)');
    assert.equal(flow[4].frames[1].waiting, '4 × 2');
    assert.equal(flow[5].expression, '4 × 2');
    assert.equal(flow[5].result, '8');
    assert.deepEqual(flow[5].changes, []);
    assert.equal(flow[6].received[0].value, '8');
    const prefix = buildFlow({ steps: steps.slice(0, 4), meta: { truncated: true } }, source);
    assert.deepEqual(flow.slice(0, 4), prefix);
});

test('compound assignment uses the old total and the observed indexed element', () => {
    const heap = (value) => ({
        roots: { nums: '1' },
        objects: [
            {
                id: '1',
                kind: 'array',
                entries: [
                    ['0', '2', null],
                    ['1', value, null],
                ],
            },
        ],
    });
    const vars = { nums: '@1', total: '2', i: '1' };
    const after = { ...vars, total: '9' };
    const update = { action: 'assign', description: 'Updated bindings' };
    const steps = [
        event(1, vars, { heap: heap('7') }),
        event(2, after, { ...update, heap: heap('7') }),
        event(3, after, { ...update, heap: heap('9') }),
        event(4),
    ];
    const flow = buildFlow({ steps }, 'for (;;) {\ntotal += nums[i];\nnums[i] = total;\n}');
    assert.equal(flow[1].expression, '2 + 7');
    assert.equal(flow[1].result, '9');
    assert.deepEqual(flow[2].changes, [{ name: 'nums[1]', before: '7', value: '9' }]);
});

test('same-depth sibling calls have distinct identities and ambiguous operands stay symbolic', () => {
    const call = { callStack: ['main', 'f'], action: 'call' };
    const steps = [
        event(1),
        ...['a', 'b'].flatMap((x) => [
            event(2, { x }, call),
            event(2, { x }, { ...call, action: 'return', returnValue: x }),
        ]),
        event(1, { value: 'ab' }),
        event(3),
    ];
    const flow = buildFlow({ steps }, 'value = f("a") + f("b")\nreturn x\nprint(value)');
    assert.notEqual(flow[1].frames[1].id, flow[3].frames[1].id);
    assert.deepEqual(
        flow[5].received.map((child) => child.value),
        ['a', 'b'],
    );
    assert.equal(flow[5].calculation, 'f("a") + f("b")');
});

test('literal text and member names survive substitution and a failed return stays pending', () => {
    const steps = [event(1, { count: '0' }, { action: 'return' })];
    const flow = buildFlow({ steps, error: 'division by zero' }, 'return "count * count" + obj.count / count');
    assert.equal(flow[0].expression, '"count * count" + obj.count / 0');
    assert.equal(flow[0].phase, 'Evaluate');
    assert.equal(flow[0].result, undefined);
});

test('a recorded false condition stays false and a closure variable stays out of the signature', () => {
    const vars = { x: '1', outer: '7' };
    const steps = [
        event(1, vars, { action: 'call', parameters: ['x'] }),
        event(2, vars, { action: 'condition', conditionMet: false }),
        event(3),
    ];
    const flow = buildFlow({ steps }, 'function main(x) {\nif (x > outer) return x;\n}');
    assert.equal(flow[0].frames[0].label, 'main(x=1)');
    assert.equal(flow[1].expression, '(1 > 7)');
    assert.equal(flow[1].result, 'false');
});
