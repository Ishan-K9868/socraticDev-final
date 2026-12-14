import { useEffect, useRef, useState } from 'react';
import { GameProps } from './arcade';
import { Choices, Listing } from './Board';
import { normalizeComplexity } from './evaluators';

export default function BigOBattle({ puzzle: p, locked, finish, hint }: GameProps<'bigo'>) {
    const [time, tick] = useState(30);
    const [relaxed, relax] = useState(() => localStorage.getItem('dojo-untimed') === 'true');
    const [bonusEligible, setBonusEligible] = useState(!relaxed);
    const answer = normalizeComplexity(p.correctComplexity);
    const feedback = answer + ' · ' + p.explanation;
    const timeout = useRef(() => {});
    timeout.current = () => finish({ won: false, message: 'Time up! ' + feedback });
    useEffect(() => {
        if (locked || relaxed) return;
        const timer = window.setInterval(() => {
            if (document.hidden || document.querySelector('[role="dialog"], .dj-popups .fixed')) return;
            tick((t) => Math.max(0, t - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [locked, relaxed]);
    useEffect(() => {
        if (!time && !locked) timeout.current();
    }, [time, locked]);
    return (
        <div className="dj-split">
            <div>
                <Listing code={p.code} lang={p.language} />
                {locked && <GrowthLab options={p.options} answer={answer} />}
            </div>
            <Choices
                choices={p.options.map(normalizeComplexity)}
                answer={answer}
                locked={locked}
                hint={hint}
                onPick={(v) => finish({ won: v === answer, message: feedback, bonus: bonusEligible ? time : 0 })}
            >
                <div className="dj-row">
                    <strong className={time <= 8 && !relaxed ? 'dj-danger' : 'dj-label'}>
                        {relaxed ? 'Zen mode' : time + 's remaining'}
                    </strong>
                    <button
                        className="dj-link"
                        disabled={locked}
                        onClick={() => {
                            localStorage.setItem('dojo-untimed', String(!relaxed));
                            setBonusEligible(false);
                            relax(!relaxed);
                        }}
                    >
                        {relaxed ? 'Enable timer' : 'Play untimed'}
                    </button>
                </div>
                {!relaxed && (
                    <div className="dj-meter">
                        <i style={{ width: (time / 30) * 100 + '%' }} />
                    </div>
                )}
                <h2>How does time scale?</h2>
                <p>
                    {/quickSort/.test(p.code)
                        ? 'Use average-case time on randomly ordered inputs.'
                        : 'Pick the best time bound shown. Assume average hash lookups.'}
                    {bonusEligible && ' Each second left earns 1 extra XP.'}
                </p>
            </Choices>
        </div>
    );
}

// Compare growth functions, not measured runtimes. Cap n so factorial remains readable.
function growth(bound: string, n: number): number {
    switch (bound) {
        case 'O(1)':
            return 1;
        case 'O(log n)':
            return Math.log2(n);
        case 'O(√n)':
            return Math.sqrt(n);
        case 'O(n)':
            return n;
        case 'O(n log n)':
            return n * Math.log2(n);
        case 'O(n²)':
            return n ** 2;
        case 'O(n³)':
            return n ** 3;
        case 'O(2^n)':
            return 2 ** n;
        case 'O(n · 2^n)':
            return n * 2 ** n;
        case 'O(n² · n!)':
            return n ** 2 * Array.from({ length: n }, (_, i) => i + 1).reduce((a, b) => a * b, 1);
        default:
            return NaN;
    }
}

function GrowthLab({ options, answer }: { options: string[]; answer: string }) {
    const [size, setSize] = useState(6);
    const values = [...new Set(options.map(normalizeComplexity))]
        .map((label) => ({ label, n: growth(label, size) }))
        .filter((x) => isFinite(x.n));
    if (values.length < 2 || !isFinite(growth(answer, size))) return null;
    const max = Math.max(...values.map((x) => x.n));
    return (
        <section className="dj-panel dj-trace">
            <div className="dj-row">
                <h3>Compare growth</h3>
                <code>n = {size}</code>
            </div>
            <input
                type="range"
                aria-label="Input size"
                value={size}
                min={2}
                max={10}
                onChange={(e) => setSize(Number(e.target.value))}
            />
            {values.map(({ label, n }) => (
                <div key={label} className={'dj-growth ' + (label === answer ? 'dj-best' : '')}>
                    <span>{label}</span>
                    <div>
                        <i style={{ width: (n / max) * 100 + '%' }} />
                    </div>
                    <span>{n.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
                </div>
            ))}
            <p>Drag to change the input size. Bars compare the formulas, ignoring constant factors.</p>
        </section>
    );
}
