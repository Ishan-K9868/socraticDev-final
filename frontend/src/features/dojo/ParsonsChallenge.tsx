import { useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { GameProps, shuffle } from './arcade';
import { Syntax } from './Board';

export default function ParsonsChallenge({ puzzle: p, locked, finish, hint, miss }: GameProps<'parsons'>) {
    const [tiles] = useState(() => shuffle([...p.solution, ...p.distractors]));
    const [stack, setStack] = useState<number[]>([]);
    const [error, flag] = useState<number>();
    const [tip, setTip] = useState(0);
    const firstError = p.solution.findIndex((line, i) => line !== tiles[stack[i]]);
    const program = useRef<HTMLElement>(null);
    const append = useRef(false);
    useLayoutEffect(() => {
        if (append.current && program.current) program.current.scrollTop = program.current.scrollHeight;
        append.current = false;
    }, [stack]);
    function drop(event: DragEvent, position: number) {
        event.preventDefault();
        event.stopPropagation();
        const raw = event.dataTransfer.getData('application/x-dojo-line');
        if (raw) move(Number(raw), position);
    }
    function move(id: number, position: number) {
        if (locked || !Number.isInteger(id) || !tiles[id]) return;
        const next = stack.filter((n) => n !== id);
        if (position >= 0) {
            if (next.length >= p.solution.length) return;
            next.splice(position, 0, id);
        }
        append.current = position === stack.length;
        flag(undefined);
        setStack(next);
    }
    function tile(id: number, i: number) {
        const placed = i >= 0;
        return (
            <div
                key={id}
                className={'dj-tile ' + (error === i ? 'no' : '')}
                draggable={!locked}
                onDragStart={(e) => e.dataTransfer.setData('application/x-dojo-line', String(id))}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e, i)}
            >
                <button
                    disabled={locked || (!placed && stack.length === p.solution.length)}
                    onClick={() => move(id, placed ? -1 : stack.length)}
                >
                    <small>{placed ? i + 1 : '+'}</small>
                    <Syntax line={tiles[id]} lang={p.language} />
                </button>
                {placed && !locked && (
                    <>
                        <button
                            aria-label={'Move line ' + (i + 1) + ' up'}
                            disabled={!i}
                            onClick={() => move(id, i - 1)}
                        >
                            ↑
                        </button>
                        <button
                            aria-label={'Move line ' + (i + 1) + ' down'}
                            disabled={i === stack.length - 1}
                            onClick={() => move(id, i + 1)}
                        >
                            ↓
                        </button>
                    </>
                )}
            </div>
        );
    }
    return (
        <>
            <h2>{p.title}</h2>
            <p>{p.description}. Tap or drag lines to build the program. Tap again to return a line.</p>
            <div className="dj-halves">
                <section
                    className="dj-tray" data-lenis-prevent
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => drop(e, -1)}
                >
                    <div className="dj-label">Line bank · {p.distractors.length} decoys</div>
                    {tiles.map((_, id) => !stack.includes(id) && tile(id, -1))}
                </section>
                <section
                    className="dj-tray" data-lenis-prevent
                    onDragOver={(e) => e.preventDefault()}
                    ref={program}
                    onDrop={(e) => drop(e, stack.length)}
                >
                    <div className="dj-label">
                        Your program · {stack.length}/{p.solution.length}
                    </div>
                    {stack.map(tile)}
                    {stack.length < p.solution.length && (
                        <div className="dj-drop">+ Add line {stack.length + 1}</div>
                    )}
                </section>
            </div>
            {!locked && (
                <div className="dj-tools">
                    <button
                        className="dj-btn primary"
                        disabled={stack.length !== p.solution.length}
                        onClick={() => {
                            if (firstError === -1)
                                finish({ won: true, message: 'Program assembled. ' + p.hints.join(' ') });
                            else {
                                flag(firstError);
                                miss(
                                    'Check line ' +
                                        (firstError + 1) +
                                        '. Everything above it matches the reference.'
                                );
                            }
                        }}
                    >
                        Check order
                    </button>
                    <button
                        className="dj-btn"
                        disabled={!stack.length}
                        onClick={() => move(stack[stack.length - 1], -1)}
                    >
                        Undo last line
                    </button>
                    <button
                        className="dj-btn"
                        onClick={() => {
                            setStack([]);
                            flag(undefined);
                        }}
                    >
                        Reset
                    </button>
                    <button
                        className="dj-link"
                        disabled={firstError < 0}
                        onClick={() => {
                            hint(p.hints[tip] || 'Line ' + (firstError + 1) + ' → ' + p.solution[firstError]);
                            setTip(tip + 1);
                        }}
                    >
                        Hint · −10 XP
                    </button>
                </div>
            )}
        </>
    );
}
