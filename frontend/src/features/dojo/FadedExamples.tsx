import { Fragment, useRef, useState } from 'react';
import { GameProps, shuffle } from './arcade';
import { Syntax } from './Board';

export default function FadedExamples({ puzzle: p, locked, finish, hint, miss }: GameProps<'faded'>) {
    const [answers, setAnswers] = useState(() => p.blanks.map(() => ''));
    const [active, focus] = useState(0);
    const [checked, setChecked] = useState(false);
    const [bank] = useState(() =>
        shuffle([...new Set([...p.blanks.map((b) => b.answer), '==', '0', '+', '1', '<'])])
    );
    const fields = useRef<(HTMLInputElement | null)[]>([]);
    const correct = answers.map((value, i) => value.trim() === p.blanks[i].answer.trim());
    function fill(i: number, value: string, advance = false) {
        const next = answers.map((a, j) => (j === i ? value : a));
        setAnswers(next);
        if (advance) {
            const empty = next.findIndex((a, j) => j > i && !a.trim());
            const target = empty < 0 ? next.findIndex((a) => !a.trim()) : empty;
            fields.current[target < 0 ? i : target]?.focus();
        }
    }
    function check() {
        setChecked(true);
        const bad = correct.indexOf(false);
        if (bad < 0)
            finish({
                won: true,
                message: 'All gaps restored. ' + p.blanks.map((b) => b.hint + ' → ' + b.answer).join(' · '),
            });
        else {
            miss(correct.filter(Boolean).length + ' of ' + correct.length + ' correct. Revisit the marked gaps.');
            fields.current[bad]?.focus();
        }
    }
    return (
        <div className="dj-split">
            <div className="dj-code">
                <div className="dj-file">
                    {p.title} · {p.language}
                </div>
                <pre className="dj-template">
                    {p.template.split('___').map((part, i) => (
                        <Fragment key={i}>
                            <Syntax line={part} lang={p.language} />
                            {i < answers.length && (
                                <input
                                    ref={(el) => {
                                        fields.current[i] = el;
                                    }}
                                    aria-label={'Blank ' + (i + 1)}
                                    spellCheck={false}
                                    autoCapitalize="off"
                                    autoComplete="off"
                                    style={{
                                        width:
                                            Math.max(4, p.blanks[i].answer.length + 2, answers[i].length + 2) +
                                            'ch',
                                    }}
                                    className={checked ? (correct[i] ? 'yes' : 'no') : i === active ? 'focus' : ''}
                                    placeholder={String(i + 1)}
                                    value={answers[i]}
                                    disabled={locked}
                                    onFocus={() => focus(i)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            if (answers.every((a) => a.trim())) check();
                                            else fields.current[answers.findIndex((a) => !a.trim())]?.focus();
                                        }
                                    }}
                                    onChange={(e) => fill(i, e.target.value)}
                                />
                            )}
                        </Fragment>
                    ))}
                </pre>
            </div>
            <section className="dj-panel">
                <div className="dj-label">
                    Gap {active + 1} / {answers.length}
                </div>
                <h2>{p.description}</h2>
                <p>Type in each gap or tap a token. Tokens can be reused.</p>
                <div className="dj-tools">
                    {bank.map((word) => (
                        <button
                            key={word}
                            className="dj-token"
                            disabled={locked}
                            onClick={() => fill(active, word, true)}
                        >
                            {word}
                        </button>
                    ))}
                </div>
                {!locked && (
                    <div className="dj-tools">
                        <button
                            className="dj-btn primary"
                            disabled={!answers.every((a) => a.trim())}
                            onClick={check}
                        >
                            Check answers
                        </button>
                        <button
                            className="dj-link"
                            onClick={() => hint('Gap ' + (active + 1) + ' · ' + p.blanks[active].hint)}
                        >
                            Hint · −10 XP
                        </button>
                    </div>
                )}
            </section>
        </div>
    );
}
