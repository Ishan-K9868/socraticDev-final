import { useState } from 'react';
import { GameProps, shuffle } from './arcade';
import { Listing } from './Board';

export default function CodeSurgery({ puzzle, finish, miss, hint, locked }: GameProps<'surgery'>) {
    const [fixed, setFixed] = useState<number[]>([]);
    const [selected, select] = useState<number>();
    const [choices, setChoices] = useState<string[]>([]);
    const [wrong, setWrong] = useState('');
    const bug = puzzle.bugs.find((b) => b.lineNumber === selected);
    const next = puzzle.bugs.find((b) => !fixed.includes(b.lineNumber));
    const lines = puzzle.buggyCode.split('\n');
    const correct = puzzle.correctCode.split('\n');
    const code = lines.map((line, i) => (fixed.includes(i + 1) ? correct[i] : line)).join('\n');
    function inspect(n: number) {
        if (n === selected) return;
        select(n);
        setWrong('');
        const target = puzzle.bugs.find((b) => b.lineNumber === n);
        if (!target) miss('Line ' + n + ' looks healthy. Trace the reported symptom.');
        else setChoices(shuffle([target.fix, target.alternative]));
    }
    function patch(value: string) {
        if (!bug) return;
        if (value !== bug.fix) {
            setWrong(value);
            miss(bug.hint);
            return;
        }
        const repaired = [...fixed, bug.lineNumber];
        select(undefined);
        setFixed(repaired);
        if (repaired.length === puzzle.bugs.length)
            finish({ won: true, message: puzzle.bugs.map((b) => b.description).join(' ') });
    }
    return (
        <div className="dj-split">
            <Listing
                code={code}
                lang={puzzle.language}
                focus={selected}
                onLine={inspect}
                marked={fixed}
                disabled={locked}
            />
            <section className="dj-panel">
                <div className="dj-label">
                    Repairs · {fixed.length}/{puzzle.bugs.length}
                </div>
                <h2>{puzzle.title}</h2>
                {puzzle.description.split('. ').map((s, i) => (
                    <p key={i} className={fixed.includes(puzzle.bugs[i]?.lineNumber) ? 'dj-strike' : ''}>
                        {s}
                    </p>
                ))}
                {bug ? (
                    <>
                        <h3>Choose a patch for line {selected}</h3>
                        {choices.map((option) => (
                            <button
                                className={'dj-patch ' + (wrong === option ? 'no' : '')}
                                key={option}
                                disabled={wrong === option || locked}
                                onClick={() => patch(option)}
                            >
                                <code>{option}</code>
                            </button>
                        ))}
                    </>
                ) : (
                    <p>{locked ? 'All patches applied.' : 'Select a faulty line, then choose the fix.'}</p>
                )}
                {next && (
                    <button className="dj-link" onClick={() => hint((bug || next).hint)}>
                        Diagnostic hint · −10 XP
                    </button>
                )}
            </section>
        </div>
    );
}
