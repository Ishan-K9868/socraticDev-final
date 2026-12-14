import { useEffect, useRef, useState } from 'react';
import type { GameProps } from './arcade';
import type { TestResult } from './evaluators/evaluateTddTests';
import { ask } from './generate';

export default function TDDChallenge({ puzzle: p, finish, miss, hint, locked, ai }: GameProps<'tdd'>) {
    const [text, write] = useState(p.functionSignature + '\n    ');
    const [results, setResults] = useState<TestResult[]>([]);
    const [unlocked, reveal] = useState(false);
    const [running, setRunning] = useState(false);
    const [error, setError] = useState('');
    const [thinking, think] = useState(false);
    const controller = useRef<AbortController>();
    useEffect(() => () => controller.current?.abort(), []);
    function edit(value: string) {
        write(value);
        setResults([]);
        setError('');
    }
    async function run() {
        if (running || locked) return;
        const task = new AbortController();
        controller.current = task;
        setRunning(true);
        setError('');
        try {
            const { evaluateTddTests } = await import('./evaluators/evaluateTddTests');
            const rows = await evaluateTddTests(text, p.testCases, task.signal);
            if (task.signal.aborted) return;
            setResults(rows);
            const visiblePassed = rows.every((r, i) => r.pass || p.testCases[i].isHidden);
            if (visiblePassed) reveal(true);
            if (rows.every((r) => r.pass))
                finish({
                    won: true,
                    message: 'All ' + rows.length + ' tests passed, including the hidden cases.',
                });
            else
                miss(
                    visiblePassed
                        ? 'Hidden cases unlocked. Check the failing inputs.'
                        : 'Compare the actual values with the expected results.'
                );
        } catch (e) {
            if (!task.signal.aborted) setError(e instanceof Error ? e.message : 'Unable to start Python.');
        } finally {
            if (!task.signal.aborted) setRunning(false);
        }
    }
    async function getHint() {
        const fallback = 'First step → ' + p.solution.split('\n')[1].trim();
        if (!ai) return hint(fallback);
        think(true);
        try {
            const result = (await ask(
                'Give one hint without code for ' + p.description + ' Return JSON {"hint":"..."}'
            )) as { hint: string };
            hint(typeof result.hint === 'string' ? result.hint : fallback);
        } catch {
            hint(fallback);
        } finally {
            think(false);
        }
    }
    return (
        <>
            <h2>{p.title}</h2>
            <p>{p.description}</p>
            <div className="dj-split">
                <div>
                    <div className="dj-code">
                        <div className="dj-file">
                            solution.py · MicroPython <span>Ctrl + Enter</span>
                        </div>
                        <textarea
                            rows={13}
                            aria-label="Python solution"
                            spellCheck={false}
                            autoCapitalize="off"
                            value={text}
                            disabled={running || locked}
                            onChange={(e) => edit(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                    e.preventDefault();
                                    void run();
                                } else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
                                    e.preventDefault();
                                    const area = e.currentTarget;
                                    const prefix = text.slice(0, area.selectionStart).split('\n').pop() || '';
                                    area.setRangeText(
                                        e.key === 'Tab'
                                            ? '    '
                                            : '\n' +
                                                  (prefix.match(/^ */)?.[0] || '') +
                                                  (prefix.trimEnd().endsWith(':') ? '    ' : ''),
                                        area.selectionStart,
                                        area.selectionEnd,
                                        'end'
                                    );
                                    edit(area.value);
                                }
                            }}
                        />
                    </div>
                    {error && (
                        <pre className="dj-danger" role="alert">
                            {error}
                        </pre>
                    )}
                    {!locked && (
                        <div className="dj-tools">
                            <button
                                className="dj-btn primary"
                                disabled={running || text.trim() === p.functionSignature}
                                onClick={run}
                            >
                                {running ? 'Running…' : 'Run tests'}
                            </button>
                            <button className="dj-link" disabled={thinking || running} onClick={getHint}>
                                {thinking ? 'Thinking…' : ai ? 'AI hint · −10 XP' : 'Hint · −10 XP'}
                            </button>
                        </div>
                    )}
                    <p>Runs locally with a 5 second limit. Some standard Python libraries are unavailable.</p>
                    {p.title === 'Palindrome Check' && (
                        <p>
                            MicroPython supports isalpha() and isdigit(). Compare opposite indices instead of using
                            a reverse slice.
                        </p>
                    )}
                </div>
                <section className="dj-panel">
                    <div className="dj-label">
                        Tests · {results.filter((r, i) => r.pass && (unlocked || !p.testCases[i].isHidden)).length}
                        /{p.testCases.length}
                    </div>
                    {p.testCases.map((test, i) => {
                        const r = results[i];
                        return test.isHidden && !unlocked ? (
                            <p key={i}>◇ Hidden test {i + 1}</p>
                        ) : (
                            <div key={i} className={'dj-test ' + (!r ? '' : r.pass ? 'yes' : 'no')}>
                                <strong>
                                    {r ? (r.pass ? '✓ ' : '✕ ') : ''}
                                    {test.description}
                                </strong>
                                <code>
                                    {test.input} → {test.expectedOutput}
                                </code>
                                {r && !r.pass && <code>Got {r.actual}</code>}
                            </div>
                        );
                    })}
                    {!unlocked && <p>Pass the visible tests to reveal the rest.</p>}
                </section>
            </div>
        </>
    );
}
