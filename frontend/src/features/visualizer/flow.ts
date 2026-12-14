import type { ExecutionStep, ExecutionTrace } from './types';

type Result = { id: number; name: string; label: string; value: string };
type Frame = { id: number; name: string; label: string; at: number; waiting: string };
type Delta = { name: string; before?: string; value: string };
export type Moment = {
    frames: Frame[];
    previous?: ExecutionStep;
    changes: Delta[];
    calculation?: string;
    phase: string;
    title: string;
    expression: string;
    result?: string;
    received: Result[];
    visit: number;
};

function shorten(value: string, length = 30) {
    return value.length > length ? value.slice(0, length - 1) + '…' : value;
}

function frameLabel(name: string, step?: ExecutionStep) {
    if (name === '<module>' || name === 'Program') return 'Program';
    if (!step || step.action !== 'call') return name;
    const entries = Object.entries(step.variables).filter(
        ([key]) => key !== 'this' && !key.startsWith('__') && (!step.parameters || step.parameters.includes(key)),
    );
    const args = entries.slice(0, 3).map(([key, v]) => key + '=' + shorten(String(v), 16));
    if (entries.length > 3) args.push('…');
    return name + '(' + args.join(', ') + ')';
}

// Compare snapshots in the same invocation, even when another call ran between them.
function differences(step: ExecutionStep, previous?: ExecutionStep): Delta[] {
    if (!previous) return [];
    const changes: Delta[] = [];
    for (const [key, raw] of Object.entries(step.variables)) {
        const value = String(raw);
        const before = Object.prototype.hasOwnProperty.call(previous.variables, key)
            ? String(previous.variables[key])
            : undefined;
        const id = step.heap?.roots[key];
        if (id && previous.heap?.roots[key] === id) {
            const old = previous.heap.objects.find((o) => o.id === id);
            const current = step.heap?.objects.find((o) => o.id === id);
            if (old && current) {
                const start = changes.length;
                for (const [field, next] of current.entries) {
                    const prior = old.entries.find(([k]) => k === field)?.[1];
                    if (prior !== next)
                        changes.push({
                            name: key + (current.kind === 'object' ? '.' + field : '[' + field + ']'),
                            before: prior,
                            value: next,
                        });
                }
                if (!current.partial)
                    for (const [field, prior] of old.entries) {
                        if (!current.entries.some(([k]) => k === field))
                            changes.push({
                                name: key + (current.kind === 'object' ? '.' + field : '[' + field + ']'),
                                before: prior,
                                value: 'removed',
                            });
                    }
                if (changes.length !== start) continue;
            }
        }
        if (before !== value) changes.push({ name: key, before, value });
    }
    return changes;
}

// Illustrate simple expressions only. Never evaluate user source or invoke an accessor.
// Leave literals, member names and ambiguous calls alone. Results always come from the VM.
const token = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|\/\/.*|#.*|[a-zA-Z_$][\w$]*|\s+|./g;

function explain(source: string, step: ExecutionStep, received: Result[], returning = false) {
    let text = source.trim().slice(0, 240);
    if (returning && /\breturn\s/.test(text)) text = text.slice(text.indexOf('return') + 6).trim();
    else if (returning && text.includes('=>')) text = text.slice(text.indexOf('=>') + 2).trim();
    if (text.includes('++') || text.includes('--') || text.includes('=>') || text.includes('/*')) {
        if (!received.length) return text;
    }
    text = text.replace(/^return\s+/, '').replace(/;$/, '');
    const parts: string[] = text.match(token) || [];
    const out: string[] = [];
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const prior = /^\s+$/.test(parts[i - 1]) ? parts[i - 2] : parts[i - 1];
        const next = i + (/^\s+$/.test(parts[i + 1]) ? 2 : 1);
        const member = prior === '.' || (prior === '>' && parts[i - 2] === '-');
        if (
            parts[next] === '(' &&
            received.length === 1 &&
            part === received[0].name &&
            parts.indexOf(part) === parts.lastIndexOf(part) &&
            !member
        ) {
            let depth = 0,
                end = next;
            for (; end < parts.length; end++) {
                if (parts[end] === '(') depth++;
                if (parts[end] === ')' && --depth === 0) break;
            }
            if (end < parts.length) {
                out.push(shorten(received[0].value));
                i = end;
                continue;
            }
        }
        const local = Object.prototype.hasOwnProperty.call(step.variables, part);
        if (
            local &&
            !member &&
            parts[next] !== '(' &&
            parts[next] !== '.' &&
            !(parts[next] === '=' && parts[next + 1] !== '=')
        ) {
            // Only read a subscript from the recorded heap. No getters or user code run here.
            if (parts[next] === '[' && parts[next + 2] === ']') {
                const key = parts[next + 1];
                const subscript = Object.prototype.hasOwnProperty.call(step.variables, key)
                    ? String(step.variables[key])
                    : key;
                const id = step.heap?.roots[part];
                const item = step.heap?.objects
                    .find((o) => o.id === id && o.kind === 'array')
                    ?.entries.find(([k]) => k === subscript);
                if (item) {
                    out.push(item[1]);
                    i = next + 2;
                    continue;
                }
            }
            const v = String(step.variables[part]);
            out.push(parts[next] === '[' ? part : /^-/.test(v) ? '(' + v + ')' : shorten(v));
        } else out.push(part === '*' && /\s/.test(parts[i - 1]) && next > i + 1 ? '×' : part);
    }
    return out.join('');
}

// Only fold a matching recorded write. Compound assignments use the old value.
function assignment(source: string, previous: ExecutionStep, change: Delta, received: Result[]) {
    const match = source.match(
        /^(?:(?:const|var|let|int|double|float|long|auto|String)\s+)?([\w$]+(?:\[[\w$]+\])?)\s*([+*/%-]?)=(?!=|>)\s*([^;]+);?$/,
    );
    if (!match) return;
    const [, target, op, rhs] = match;
    const name = target.replace(/\[(\w+)\]/, (_, key) => '[' + String(previous.variables[key] ?? key) + ']');
    if (name !== change.name) return;
    const value = explain(rhs, previous, received);
    if (op && change.before !== undefined) return change.before + ' ' + (op === '*' ? '×' : op) + ' ' + value;
    return value === change.value ? name : value;
}

function describe(
    step: ExecutionStep,
    source: string,
    frame: Frame,
    caller: Frame | undefined,
    previous: ExecutionStep | undefined,
    changes: Delta[],
    received: Result[],
    final: boolean,
) {
    const result = step.returnValue;
    const entered = step.action === 'call';
    const finished = step.description === 'Program complete';
    const isReturn = /^return\b/.test(source) || step.description === 'Evaluate return value';
    const check = /^(?:else\s+)?(?:if|elif|while)\b/.test(source);
    const loop = step.action === 'loop' || /^for\b/.test(source);
    const print = /\b(?:print(?:ln|f)?|console\.log|cout)\b/.test(source);
    const expression = explain(source, step, [], isReturn);
    if (result !== undefined) {
        const value = explain(source, previous?.line === step.line ? previous : step, received, true);
        return {
            phase: 'Return',
            title: frame.label + ' returns ' + shorten(result) + (caller ? ' to ' + caller.label : ''),
            expression: value && value !== result && value !== '}' ? value : frame.label,
            result,
        };
    }
    if (
        step.description.startsWith('Exception ') ||
        step.description.startsWith('Leave ') ||
        step.description.startsWith('Yield ')
    ) {
        return { phase: 'Control flow', title: step.description, expression: source };
    }
    if (finished || final)
        return {
            phase: 'Complete',
            title: 'Program finished',
            expression: step.output ? 'Console output' : '',
            result: step.output?.trimEnd(),
        };
    if (check && !isReturn && !step.description.startsWith('Call ')) {
        const condition = explain(source.split(/\s+return\b/)[0], step, [])
            .replace(/^(?:else\s+)?(?:if|elif|while)\s*/, '')
            .replace(/[:{]\s*$/, '')
            .trim();
        return {
            phase: 'Condition',
            title:
                step.conditionMet === undefined
                    ? 'Check the condition in ' + frame.label
                    : step.conditionMet
                      ? 'Take this branch'
                      : 'Skip this branch',
            expression: condition,
            result: step.conditionMet?.toString(),
        };
    }
    if (isReturn) {
        const nested = expression.match(/\b[a-zA-Z_$][\w$]*\s*\([^()]*\)/);
        const title = nested
            ? frame.label + ' needs the result of ' + nested[0]
            : 'Find the value to return from ' + frame.label;
        return { phase: 'Evaluate', title, expression };
    }
    if (step.action === 'assign' && step.description === 'Updated bindings') {
        const fn = source.match(/^(?:const|let|var)\s+([\w$]+)\s*=\s*.*=>/);
        if (fn) return { phase: 'Define', title: 'Define the function ' + fn[1], expression: source };
        const change = changes[0];
        if (change && previous) {
            return {
                phase: 'Update',
                title: (change.before === undefined ? 'Set ' : 'Update ') + change.name,
                expression: assignment(source, previous, change, received) ?? source.replace(/;$/, ''),
                result: shorten(change.value, 64),
            };
        }
        return {
            phase: 'Assignment',
            title: previous ? 'No visible change to the values' : 'Set the initial values',
            expression: source,
        };
    }
    if (loop)
        return {
            phase: 'Loop',
            title:
                step.description === 'Next iteration'
                    ? 'Start the next iteration'
                    : 'Check the loop in ' + frame.label,
            expression: source,
        };
    if (print)
        return {
            phase: 'Output',
            title: 'Prepare the value to print',
            expression: /\([^()]*\([^()]*\)/.test(source) ? source : expression,
        };
    if (entered) return { phase: 'Call', title: 'Start ' + frame.label, expression: source };
    if (received.length) return { phase: 'Resume', title: 'Continue in ' + frame.label, expression: source };
    if (step.output) return { phase: 'Output', title: 'The console received new output', expression: source };
    if (step.action === 'assign' || /(?:^|[^!=<>])=(?!=)/.test(source)) {
        return { phase: 'Assignment', title: 'Calculate the new value in ' + frame.label, expression: source };
    }
    return {
        phase: 'Execute',
        title:
            source === '}'
                ? 'Finish this block in ' + frame.label
                : 'Run line ' + step.line + ' in ' + frame.label,
        expression,
    };
}

/** Replay once, retaining only facts visible up to each stop. Scrubbing never borrows future values. */
export function buildFlow(trace: ExecutionTrace, code: string): Moment[] {
    const lines = code.split('\n');
    const frames: Frame[] = [];
    const results: Result[][] = [];
    const counts = new Map<string, number>();
    let id = 0;
    return trace.steps.map((step, index) => {
        const stack = step.callStack.length ? step.callStack : ['Program'];
        const depth = stack.length - 1;
        let common = 0;
        while (common < stack.length && frames[common]?.name === stack[common]) common++;
        if (step.action === 'call' && step.description !== 'Call function' && common === stack.length) common--;
        frames.length = results.length = common;
        for (let i = common; i <= depth; i++) {
            const name = stack[i];
            frames.push({
                id: ++id,
                name,
                label: frameLabel(name, i === depth ? step : undefined),
                at: -1,
                waiting: '',
            });
            results.push([]);
        }
        const frame = frames[depth];
        const previous = trace.steps[frame.at];
        const received = results[depth];
        results[depth] = [];
        const changes = differences(step, previous);
        const source = lines[step.line - 1]?.trim() ?? '';
        const key = frame.id + '/' + step.line + '/' + step.action + '/' + step.description;
        const visit = (counts.get(key) ?? 0) + 1;
        counts.set(key, visit);
        const final = index === trace.steps.length - 1 && !trace.error && !trace.meta?.truncated;
        const description = describe(step, source, frame, frames[depth - 1], previous, changes, received, final);
        // Show the actual argument binding once the called frame exists.
        const parent = frames[depth - 1];
        if (parent && parent.at >= 0 && (frame.at < 0 || step.returnValue !== undefined)) {
            const origin = trace.steps[parent.at];
            const text = lines[origin.line - 1] ?? '';
            const value = step.returnValue ?? frame.label;
            const waiting = explain(text, origin, [
                { id: frame.id, name: frame.name, label: frame.label, value },
            ]);
            frames[depth - 1] = { ...parent, waiting };
        }
        frames[depth] = { ...frame, at: index, waiting: explain(source, step, []) };
        const calculation =
            previous &&
            changes.length &&
            step.description !== 'Updated bindings' &&
            previous.description !== 'Updated bindings' &&
            previous.returnValue === undefined
                ? assignment(lines[previous.line - 1]?.trim() ?? '', previous, changes[0], received)
                : undefined;
        const moment = { ...description, calculation, frames: [...frames], changes, previous, received, visit };
        if (step.returnValue !== undefined) {
            frames.pop();
            results.pop();
            if (depth)
                results[depth - 1].push({
                    id: frame.id,
                    name: frame.name,
                    label: frame.label,
                    value: step.returnValue,
                });
        }
        return moment;
    });
}
