import type { ExecutionTrace } from './types';

export interface Question {
    target: number;
    line?: number;
    prompt: string;
    before: number;
    answer: string;
    choices: string[];
    explanation: string;
}

export function questions(trace: ExecutionTrace): Question[] {
    const all: Question[] = [];
    const used = new Set<string>();
    const python = trace.meta?.engine === 'python_deterministic';
    const debuggerTrace = / · (JDI|GDB)$/.test(trace.meta?.engine || '');
    for (let i = 1; i < trace.steps.length; i++) {
        const before = trace.steps[i - 1], after = trace.steps[i];
        if (!debuggerTrace && (python ? before.action !== 'assign' : after.action !== 'assign')) continue;
        if (before.callStack.length !== after.callStack.length || !before.callStack.every((n,j) => after.callStack[j] === n)) continue;
        const changes = Object.entries(after.variables).map(([name, value]) =>
            ({ name, old: String(before.variables[name]), value: String(value) }));
        for (const o of after.heap?.objects || []) {
            const name = Object.keys(after.heap!.roots).find(n => after.heap!.roots[n] === o.id);
            const old = before.heap?.objects.find(n => n.id === o.id);
            if (!name || !old) continue;
            for (const [key, value] of o.entries) {
                changes.push({ name: name + (o.kind !== 'object' ? '[' + key + ']' : '.' + key),
                    value, old: old.entries.find(e => e[0] === key)?.[1] ?? '' });
            }
        }
        const change = changes.find(c => c.old !== c.value && /^-?\d{1,8}$/.test(c.value) && /^-?\d{1,8}$/.test(c.old));
        if (!change) continue;
        const { name, old, value } = change;
        const line = python || debuggerTrace ? before.line : after.line;
        if (used.has(name + value)) continue;
        used.add(name + value);
        const candidates = [...new Set([value, old, String(+value + 1), String(+value - 1), String(+value + 2)])].slice(0, 4);
        const shift = (line + i) % candidates.length;
        all.push({ before: i - 1, target: i, line, prompt: `After line ${line}, what will ${name} be?`, answer: value,
            choices: [...candidates.slice(shift), ...candidates.slice(0, shift)],
            explanation: `Line ${line} changes ${name} from ${old} to ${value}.` });
        if (all.length >= 4) break;
    }
    const answer = trace.finalOutput.trim();
    if (answer && answer.length <= 100 && !trace.error && !trace.meta?.truncated) {
        const choices = [...new Set([answer, ...trace.steps.flatMap(s => Object.values(s.variables).map(String))
            .filter(s => /^-?\d{1,8}$/.test(s)).reverse(), '0', '1', '2', 'No output'])].slice(0, 4);
        const shift = trace.steps.length % choices.length;
        all.push({ before: 0, target: trace.steps.length - 1, prompt: 'What will the console show at the end?', answer,
            choices: [...choices.slice(shift), ...choices.slice(0, shift)], explanation: 'The program prints ' + answer + '.' });
    }
    return all;
}
