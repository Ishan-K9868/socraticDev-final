import { useState, useEffect } from 'react';
import { GameProps } from './arcade';
import { Choices, Listing } from './Board';

export default function MentalCompiler({ puzzle: p, locked, finish, hint }: GameProps<'mental'>) {
    const [step, jump] = useState(0);
    const [playing, play] = useState(false);
    useEffect(() => {
        if (!playing) return;
        const timer = setTimeout(() => {
            if (step + 1 < p.traceSteps.length) jump(step + 1);
            else play(false);
        }, 1250);
        return () => clearTimeout(timer);
    }, [playing, step, p]);
    const trace = p.traceSteps[step];
    return (
        <div className="dj-split">
            <div>
                <Listing code={p.code} lang={p.language} focus={locked ? trace.line : undefined} />
                {locked && (
                    <section className="dj-panel dj-trace">
                        <div className="dj-row">
                            <button className="dj-btn" disabled={!step} onClick={() => jump(step - 1)}>
                                ← Prev
                            </button>
                            <span className="dj-label">
                                Step {step + 1} / {p.traceSteps.length}
                            </span>
                            <button
                                className="dj-btn"
                                disabled={step + 1 === p.traceSteps.length}
                                onClick={() => jump(step + 1)}
                            >
                                Next →
                            </button>
                        </div>
                        <button
                            className="dj-link"
                            onClick={() => {
                                if (!playing && step === p.traceSteps.length - 1) jump(0);
                                play(!playing);
                            }}
                        >
                            {playing ? 'Pause trace' : 'Play trace'}
                        </button>
                        <input
                            type="range"
                            aria-label="Trace step"
                            min="0"
                            max={p.traceSteps.length - 1}
                            value={step}
                            onChange={(e) => {
                                play(false);
                                jump(Number(e.target.value));
                            }}
                        />
                        <div aria-live="polite">
                            <div className="dj-tools">
                                {Object.entries(trace.variables).map(([k, v]) => (
                                    <code key={k}>
                                        {k} = {String(v)}
                                    </code>
                                ))}
                            </div>
                            <p>
                                Line {trace.line} · {trace.explanation}
                            </p>
                        </div>
                    </section>
                )}
            </div>
            <Choices
                answer={p.expectedOutput}
                choices={p.wrongOptions}
                locked={locked}
                hint={hint}
                onPick={(v) =>
                    finish({
                        won: v === p.expectedOutput,
                        message:
                            'Output → ' +
                            p.expectedOutput +
                            '. ' +
                            p.traceSteps[p.traceSteps.length - 1].explanation,
                    })
                }
            >
                <div className="dj-label">Output prediction</div>
                <h2>{p.title}</h2>
                <p>
                    {locked
                        ? 'Scrub through the trace to see how the values change.'
                        : 'What gets printed? Pick an answer or press its number.'}
                </p>
            </Choices>
        </div>
    );
}
