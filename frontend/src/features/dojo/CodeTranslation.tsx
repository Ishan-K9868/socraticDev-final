import { useState } from 'react';
import { GameProps, shuffle } from './arcade';
import { Listing } from './Board';
import { evaluateTranslation } from './evaluators';

export default function CodeTranslation({ puzzle: p, locked, finish, miss, hint }: GameProps<'translation'>) {
    const [text, write] = useState('');
    const [step, advance] = useState(0);
    const [lines] = useState(() => {
        const pieces = p.correctSolution.split(/(?<=\n)/);
        return shuffle(
            pieces.flatMap((line) => {
                const parts = line.split(/(?<=\s)(?=\S)/);
                if (parts.length < 3) return [line];
                const cut = Math.floor(parts.length / 2);
                return [parts.slice(0, cut).join(''), parts.slice(cut).join('')];
            })
        );
    });
    const [used, setUsed] = useState<number[]>([]);
    function reset() {
        setUsed([]);
        write('');
    }
    return (
        <>
            <div className="dj-halves">
                <Listing code={p.sourceCode} lang={p.sourceLanguage} />
                <div className="dj-code">
                    <div className="dj-file">Target · {p.targetLanguage}</div>
                    <textarea
                        aria-label="Translation"
                        spellCheck={false}
                        rows={Math.max(5, p.correctSolution.split('\n').length)}
                        disabled={locked}
                        value={text}
                        placeholder="Build the translation below or type here…"
                        onChange={(e) => {
                            write(e.target.value);
                            setUsed([]);
                        }}
                    />
                </div>
            </div>
            {!locked && (
                <section className="dj-panel">
                    <h3>Reconstruct the exact target using these fragments</h3>
                    <p>Tap in order. ↵ ends a line. You can also edit the target directly.</p>
                    <div className="dj-tools">
                        {lines.map((line, i) => (
                            <button
                                key={i}
                                className="dj-token"
                                disabled={used.includes(i)}
                                onClick={() => {
                                    write(text + line);
                                    setUsed([...used, i]);
                                }}
                            >
                                {line.replace(/\n$/, '↵')}
                            </button>
                        ))}
                    </div>
                    <div className="dj-tools">
                        <button
                            className="dj-btn primary"
                            disabled={!text.trim()}
                            onClick={() => {
                                const result = evaluateTranslation(text, p.correctSolution);
                                if (result.correct) finish({ won: true, message: p.explanation });
                                else miss(result.message);
                            }}
                        >
                            Check translation
                        </button>
                        <button
                            className="dj-btn"
                            disabled={!used.length}
                            onClick={() => {
                                write(text.slice(0, -lines[used[used.length - 1]].length));
                                setUsed(used.slice(0, -1));
                            }}
                        >
                            Undo
                        </button>
                        <button className="dj-btn" onClick={reset}>
                            Reset
                        </button>
                        <button
                            className="dj-link"
                            onClick={() => {
                                const i = p.correctSolution.split('').findIndex((c, index) => c !== text[index]);
                                hint(
                                    p.hints[step] ||
                                        (i < 0
                                            ? 'Check for extra characters.'
                                            : 'Next part → ' + p.correctSolution.slice(i, i + 18))
                                );
                                advance(step + 1);
                            }}
                        >
                            Hint · −10 XP
                        </button>
                    </div>
                </section>
            )}
        </>
    );
}
