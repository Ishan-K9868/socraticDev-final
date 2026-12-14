import { sendMessageToGemini } from '../../services/gemini';
import type { Examples, Mode } from './arcade';

export async function ask(prompt: string): Promise<unknown> {
    let timer: number | undefined;
    try {
        const text = await Promise.race([
            sendMessageToGemini([{ role: 'user', content: prompt }], 'building'),
            new Promise<never>((_, reject) => {
                timer = window.setTimeout(() => reject(Error('Timed out')), 18000);
            }),
        ]);
        return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    } finally {
        clearTimeout(timer);
    }
}

// Check every nested field before mounting a generated board. Never run AI-provided tests or code.
function matches(sample: unknown, value: unknown): boolean {
    if (Array.isArray(sample))
        return (
            Array.isArray(value) &&
            value.length > 0 &&
            value.length <= 40 &&
            value.every((v) => matches(sample[0], v))
        );
    if (sample && typeof sample === 'object')
        return (
            !!value &&
            typeof value === 'object' &&
            Object.keys(value).every((key) => Object.prototype.hasOwnProperty.call(sample, key)) &&
            Object.entries(sample).every(([k, v]) =>
                k === 'variables'
                    ? !!Reflect.get(value, k) &&
                      typeof Reflect.get(value, k) === 'object' &&
                      Object.values(Reflect.get(value, k)).every((x) =>
                          ['number', 'string', 'boolean'].includes(typeof x)
                      )
                    : matches(v, Reflect.get(value, k))
            )
        );
    if (typeof sample === 'string') return typeof value === 'string' && !!value.trim() && value.length <= 4000;
    return typeof sample === typeof value;
}
export function validPuzzle(mode: Mode, sample: Examples[Mode], value: unknown) {
    if (!matches(sample, value)) return false;
    const p = value as Examples[Mode];
    if ('solution' in p && mode === 'parsons') return p.solution.length >= 2 && p.solution.length <= 18;
    if ('misconception' in p) return p.misconception !== p.answer;
    if ('bugs' in p) {
        const lines = p.buggyCode.split('\n');
        for (const b of p.bugs) {
            const line = lines[b.lineNumber - 1];
            if (!line || new Set([line.trim(), b.fix.trim(), b.alternative.trim()]).size !== 3) return false;
            lines[b.lineNumber - 1] = line.match(/^\s*/)![0] + b.fix.trim();
        }
        return (
            new Set(p.bugs.map((b) => b.lineNumber)).size === p.bugs.length && lines.join('\n') === p.correctCode
        );
    }
    if ('blanks' in p) {
        let i = 0;
        return (
            p.template.replace(/___/g, () => p.blanks[i++]?.answer ?? '') === p.fullCode && i === p.blanks.length
        );
    }
    if ('clues' in p && !p.clues.every((n) => Number.isInteger(n) && !!p.code.split('\n')[n - 1]?.trim()))
        return false;
    if ('options' in p)
        return (
            p.options.length <= 6 &&
            new Set(p.options).size >= 3 &&
            p.options.includes('correctAnswer' in p ? p.correctAnswer : p.correctComplexity)
        );
    if ('traceSteps' in p)
        return (
            new Set([...p.wrongOptions, p.expectedOutput]).size >= 3 &&
            p.traceSteps.every(
                (t) => Number.isInteger(t.line) && t.line >= 1 && t.line <= p.code.split('\n').length
            )
        );
    if ('sourceLanguage' in p && 'sourceLanguage' in sample)
        return p.targetLanguage === sample.targetLanguage && p.sourceLanguage === sample.sourceLanguage;
    return true;
}
export async function generate(mode: Mode, language: string, sample: Examples[Mode]) {
    const value =
        await ask(`Make a NEW short ${mode} coding puzzle in ${language}. Return only JSON with exactly the example schema.
Use a different algorithm. Preserve indentation. One-based line numbers. For repairs, replace only the faulty lines
with complete single-line fixes. For blanks use ___ and exact replacement tokens. For translation keep the same pair.
Supply four distinct options including the correct answer for multiple choice. Avoid clues in names.
Example: ${JSON.stringify(sample)}`);
    if (!validPuzzle(mode, sample, value)) throw Error('Invalid puzzle');
    const puzzle = value as Examples[Mode];
    if ('language' in puzzle && puzzle.language.toLowerCase() !== language) throw Error('Wrong language');
    return puzzle;
}
