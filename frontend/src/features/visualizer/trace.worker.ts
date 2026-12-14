import { readHeap } from './memory';
import { transform } from '@babel/standalone';
import type { NodePath, PluginObj, types as T } from '@babel/core';
import variant from '@jitl/quickjs-wasmfile-release-sync';
import wasmLocation from '@jitl/quickjs-wasmfile-release-sync/wasm?url';
import { newQuickJSWASMModuleFromVariant, newVariant } from 'quickjs-emscripten-core';
import { MAX_STEPS, TIMEOUT_MS, type ExecutionStep, type ExecutionTrace } from './types';

function instrument(source: string, typescript: boolean, hook: string) {
    const code = typescript ? transform(source, {
        filename: 'snippet.ts', presets: [['typescript', { onlyRemoveTypeImports: true }]], retainLines: true,
    }).code! : source;

    function plugin({ types: t }: { types: typeof T }): PluginObj {
        function probe(path: NodePath, action: string, description: string, line = path.node.loc?.start.line || 1) {
            // Read bindings lazily inside the guest. A binding can still be in its temporal dead zone.
            const names = Object.keys(path.scope.getAllBindings()).slice(0, 32);
            const readers = names.map(name => t.arrayExpression([
                t.stringLiteral(name), t.arrowFunctionExpression([], t.identifier(name)),
                t.booleanLiteral(action === 'call' && path.scope.bindings[name]?.kind === 'param'),
            ]));
            return t.callExpression(t.identifier(hook), [
                t.numericLiteral(line), t.stringLiteral(action), t.stringLiteral(description), t.arrayExpression(readers),
            ]);
        }

        function mark(path: NodePath, action: string, description: string, line?: number) {
            return t.expressionStatement(probe(path, action, description, line));
        }

        return { visitor: {
            Program: {
                exit(path) {
                    path.pushContainer('body', mark(path, 'execute', 'Program complete', source.split('\n').length));
                },
            },
            Function: {
                enter(path: NodePath<T.Function>) {
                    if (!path.node.loc) { path.skip(); return; }
                    if (path.node.async || path.node.generator) throw path.buildCodeFrameError('Trace synchronous functions only.');
                    const location = path.node.body.loc;
                    path.ensureBlock();
                    const body = path.node.body;
                    if (t.isBlockStatement(body) && t.isReturnStatement(body.body[0]) && !body.body[0].loc) {
                        body.body[0].loc = location;
                    }
                },
                exit(path) {
                    const node = path.node;
                    const body = node.body;
                    if (!t.isBlockStatement(body) || !node.loc) return;
                    const name = ('id' in node && node.id?.name)
                        || ('key' in node && t.isIdentifier(node.key) && node.key.name)
                        || (t.isVariableDeclarator(path.parent) && t.isIdentifier(path.parent.id) && path.parent.id.name)
                        || 'callback';
                    // Keep declarations in one lexical block. finally also runs on an early return or throw.
                    const error = path.scope.generateUidIdentifier('error');
                    const failed = t.catchClause(error, t.blockStatement([
                        mark(path, 'unwind', name), t.throwStatement(t.cloneNode(error)),
                    ]));
                    body.body = [mark(path, 'call', name), t.tryStatement(t.blockStatement(body.body), failed,
                        t.blockStatement([mark(path, 'exit', name, node.loc.end.line)]))];
                },
            },
            Loop: {
                enter(path: NodePath<T.Loop>) { path.ensureBlock(); },
                exit(path) {
                    const body = path.get('body');
                    if (body.isBlockStatement()) body.unshiftContainer('body', mark(body, 'loop', 'Next iteration', path.node.loc?.start.line));
                },
            },
            IfStatement(path) {
                for (const key of ['consequent', 'alternate'] as const) {
                    const child = path.node[key];
                    if (child && !t.isBlockStatement(child)) path.node[key] = t.blockStatement([child]);
                }
            },
            Statement: {
                exit(path) {
                    if (!path.node.loc || !path.inList || path.isBlockStatement() || path.isFunctionDeclaration()
                        || path.isEmptyStatement() || path.isLoop()) return;
                    if (path.isImportDeclaration() || path.isExportDeclaration()) {
                        throw path.buildCodeFrameError('Use a self-contained snippet without module imports or exports.');
                    }
                    if (path.isVariableDeclaration() || (path.isExpressionStatement()
                        && (t.isAssignmentExpression(path.node.expression) || t.isUpdateExpression(path.node.expression)))) {
                        path.insertAfter(mark(path, 'assign', 'Updated bindings'));
                    } else if (path.isReturnStatement()) {
                        path.insertBefore(mark(path, 'execute', 'Evaluate return value'));
                        const result = probe(path, 'return', 'Return value');
                        // Pass through the actual value, including object identity and side effects.
                        result.arguments.push(path.node.argument ?? t.unaryExpression('void', t.numericLiteral(0)));
                        path.node.argument = result;
                    } else if (path.isIfStatement()) {
                        const check = probe(path, 'condition', 'Evaluate condition');
                        check.arguments.push(path.node.test);
                        path.node.test = check;
                    } else path.insertBefore(mark(path, 'execute', 'Execute statement'));
                },
            },
            Import(path) { throw path.buildCodeFrameError('Dynamic imports are unavailable.'); },
            AwaitExpression(path) { throw path.buildCodeFrameError('Trace synchronous code only.'); },
        } };
    }

    return transform(code, { plugins: [plugin], sourceType: 'unambiguous' }).code!;
}

// This source runs entirely inside QuickJS. No browser APIs or module loader are installed.
// Use descriptors to avoid invoking getters while rendering local objects.
const prelude = `
const { mark: HOOK, console } = ((send) => {
    delete globalThis.__record;
    const stringify = JSON.stringify;
    const descriptor = Object.getOwnPropertyDescriptor;
    function show(value, depth = 0) {
        if (typeof value === 'function') return '[function]';
        if (typeof value === 'string') return stringify(value.slice(0, 160));
        if (typeof value === 'bigint') return String(value) + 'n';
        if (value === null || typeof value !== 'object') return String(value);
        if (depth > 1) return '…';
        const array = Array.isArray(value);
        const values = [];
        for (const key of Object.keys(value)) {
            if (values.length === 10) { values.push('…'); break; }
            const prop = descriptor(value, key);
            values.push((array ? '' : key + ': ') + (prop && 'value' in prop ? show(prop.value, depth + 1) : '[getter]'));
        }
        return ((array ? '[' : '{') + values.join(', ') + (array ? ']' : '}')).slice(0, 240);
    }
    const identities = new WeakMap();
    let count = 0;
    function capture(readers) {
        const roots = Object.create(null), vars = Object.create(null), objects = [];
        let budget = 64;
        function visit(value) {
            if (!value || typeof value !== 'object') return null;
            if (!identities.has(value)) identities.set(value, String(++count));
            const id = identities.get(value);
            if (objects.some(o => o.id === id)) return id;
            if (!budget || objects.length >= 16) return null;
            const node = {id, kind: Array.isArray(value) ? 'array' : 'object', entries: []};
            objects.push(node);
            for (const key of Object.keys(value)) {
                if (!budget || node.entries.length === 20) { node.partial = true; break; }
                budget--;
                const prop = descriptor(value, key);
                if (!prop || !('value' in prop)) continue;
                const link = visit(prop.value);
                node.entries.push([key.slice(0, 40), link ? '@' + link : show(prop.value).slice(0, 50), link]);
            }
            return id;
        }
        for (const [name, read] of readers) {
            try {
                const value = read();
                if (typeof value === 'function') continue;
                vars[name] = show(value);
                const id = visit(value);
                if (id) roots[name] = id;
            } catch {}
        }
        return [vars, {roots, objects}, readers.filter(item => item[2]).map(item => item[0])];
    }
    function log(...items) {
        send(stringify([0, 'output', items.map(v => typeof v === 'string' ? v : show(v)).join(' ').slice(0, 8192) + '\\n']));
    }
    return {console: {log, warn: log, info: log, error: log}, mark(line, action, label, readers, value) {
        send(stringify([line, action, label, ...capture(readers), action === 'return' ? show(value) : action === 'condition' ? !!value : null]));
        return value;
    }};
})(globalThis.__record);
`;

async function trace(code: string, typed: boolean): Promise<ExecutionTrace> {
    const hook = '__mark' + crypto.getRandomValues(new Uint32Array(1))[0];
    const program = instrument(code, typed, hook);
    if (program.length > 2_000_000) throw new Error('Too many probes. Trace a smaller function.');
    const module = await newQuickJSWASMModuleFromVariant(newVariant(variant, { wasmLocation }));
    const vm = module.newContext();
    const started = performance.now();
    const steps: ExecutionStep[] = [];
    const stack = ['Program'];
    const pending = new Map<number, ExecutionStep>();
    let finalOutput = '';
    let output = '';
    let truncated = false;
    let error: string | undefined;
    try {
        vm.runtime.setMemoryLimit(24 * 1024 * 1024);
        vm.runtime.setMaxStackSize(512 * 1024);
        vm.runtime.setInterruptHandler(() => truncated || performance.now() - started > TIMEOUT_MS);
        const record = vm.newFunction('record', raw => {
            if (truncated || !raw || vm.typeof(raw) !== 'string') return;
            const json = vm.getString(raw);
            if (json.length > 32000) { truncated = true; return; }
            const [line, action, label, variables, heap, params, result] = JSON.parse(json);
            if (typeof label !== 'string' || !Number.isInteger(line)) return;
            if (action === 'output') {
                const chunk = label.slice(0, 32768 - finalOutput.length);
                output += chunk;
                finalOutput += chunk;
                if (chunk.length < label.length) truncated = true;
                return;
            }
            // A finally clause may replace a pending return or throw before the frame exits.
            if (action === 'unwind') { pending.delete(stack.length); return; }
            if (action === 'exit') {
                const result = pending.get(stack.length);
                pending.delete(stack.length);
                stack.pop();
                if (result) {
                    if (steps.length >= MAX_STEPS) { truncated = true; return; }
                    steps.push({ ...result, output });
                    output = '';
                }
                return;
            }
            if (!['execute', 'call', 'return', 'assign', 'condition', 'loop'].includes(action)
                || !variables || typeof variables !== 'object') return;
            if (steps.length >= MAX_STEPS || stack.length > 100) { truncated = true; return; }
            if (action === 'call') stack.push(label);
            const step: ExecutionStep = { line, action, description: action === 'call' ? 'Enter ' + label : label, variables,
                parameters: action === 'call' && Array.isArray(params) ? params : undefined,
                conditionMet: typeof result === 'boolean' ? result : undefined,
                returnValue: typeof result === 'string' ? result : undefined,
                heap: readHeap(heap), callStack: [...stack], output };
            if (action === 'return') { pending.set(stack.length, step); return; }
            steps.push(step);
            output = '';
        });
        vm.setProp(vm.global, '__record', record);
        record.dispose();
        for (const script of [prelude.replace('HOOK', hook), program]) {
            const result = vm.evalCode(script, 'snippet.js', { type: 'global' });
            if (result.error) {
                if (!truncated) error = performance.now() - started >= TIMEOUT_MS ? 'Execution exceeded 3 seconds.' : vm.getString(result.error).slice(0, 400);
                result.error.dispose();
                break;
            }
            result.value.dispose();
        }
        if (!error && !truncated && vm.runtime.hasPendingJob()) error = 'Pending asynchronous work cannot be traced.';
    } finally {
        vm.dispose();
    }
    return { steps, finalOutput, error, meta: { engine: 'QuickJS', truncated,
        limits: { max_steps: MAX_STEPS, timeout_ms: TIMEOUT_MS }, duration_ms: Math.round(performance.now() - started) } };
}

self.onmessage = async ({ data }: MessageEvent<{ code: string; language: string }>) => {
    try {
        self.postMessage({ result: await trace(data.code, data.language === 'typescript') });
    } catch (e) {
        self.postMessage({ error: e instanceof Error ? e.message : 'Unable to trace this program.' });
    }
};
