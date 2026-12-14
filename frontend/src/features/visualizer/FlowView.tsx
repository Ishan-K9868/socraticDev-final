import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { Moment } from './flow';
import type { ExecutionStep } from './types';
import './flow.css';

interface Props {
    children: React.ReactNode;
    moment: Moment;
    step: ExecutionStep;
    index: number;
    speed: number;
    jump: (index: number) => void;
}

export function FlowView({ children, moment, step, index, speed, jump }: Props) {
    const { frames, phase, title, expression, result, received, changes, visit } = moment;
    const duration = useReducedMotion() ? 0 : Math.min(0.34, 0.5 / speed);
    const transition = { duration, ease: 'easeOut' } as const;
    const enter = { opacity: 0, y: duration ? 9 : 0 };
    const shown = { opacity: 1, y: 0 };
    const moves = frames.length > 5 ? frames.slice(-5) : frames;
    const past = moment.previous;
    return (
        <>
            <div className="vz-event vz-story" aria-live="polite" aria-atomic="true">
                <small>
                    Line {step.line} · {phase}
                    {visit > 1 && ' · Visit ' + visit}
                </small>
                <motion.div key={index} initial={enter} animate={shown} transition={transition}>
                    <strong>{title}</strong>
                    {received.slice(-3).map((call, i) => (
                        <div className="vz-received" key={i}>
                            <code>{call.label}</code> sent back{' '}
                            <motion.b
                                layoutId={duration ? 'returned-' + call.id : undefined}
                                transition={transition}
                            >
                                {call.value}
                            </motion.b>
                        </div>
                    ))}
                    {(expression || result !== undefined) && (
                        <div className="vz-formula">
                            <code>{expression}</code>
                            {result !== undefined && (
                                <motion.b
                                    layoutId={
                                        duration && phase === 'Return'
                                            ? 'returned-' + frames[frames.length - 1].id
                                            : undefined
                                    }
                                    initial={{ opacity: 0, x: duration ? -18 : 0 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ ...transition, delay: duration * 0.55 }}
                                >
                                    → {result}
                                </motion.b>
                            )}
                        </div>
                    )}
                    {!!changes.length && (
                        <div className="vz-deltas">
                            <small>
                                {step.description === 'Updated bindings' ? 'Changed' : 'Since line ' + past?.line}
                            </small>
                            {changes.slice(0, 4).map(({ name, before, value }, i) => (
                                <code key={i}>
                                    {name}{' '}
                                    {i === 0 && moment.calculation && moment.calculation !== name
                                        ? ' = ' + moment.calculation
                                        : before !== undefined && <del>{before}</del>}{' '}
                                    → <b>{value}</b>
                                </code>
                            ))}
                            {changes.length > 4 && <small>+{changes.length - 4} more</small>}
                        </div>
                    )}
                </motion.div>
            </div>
            <div className="vz-inspect">
                <section>
                    <h3>
                        Call stack <span>{frames.length}</span>
                    </h3>
                    <div className="vz-stack vz-frames">
                        {moves.length < frames.length && (
                            <button onClick={() => jump(frames[frames.length - 6].at)}>
                                ↑ {frames.length - 5} earlier calls
                            </button>
                        )}
                        <AnimatePresence initial={false} mode="popLayout">
                            {moves.map((frame) => {
                                const active = frame === frames[frames.length - 1];
                                return (
                                    <motion.button
                                        key={frame.id}
                                        layout={duration ? 'position' : false}
                                        initial={enter}
                                        animate={shown}
                                        exit={{ opacity: 0, y: duration ? -12 : 0 }}
                                        transition={transition}
                                        aria-current={active ? 'step' : undefined}
                                        onClick={() => jump(frame.at)}
                                        disabled={frame.at < 0}
                                        title={active ? title : 'Revisit the waiting call'}
                                    >
                                        <i aria-hidden="true">{active ? '●' : '·'}</i>
                                        <code>{frame.label}</code>
                                        {!active && (
                                            <motion.code
                                                className="vz-wait"
                                                key={frame.waiting}
                                                initial={enter}
                                                animate={shown}
                                                transition={transition}
                                            >
                                                {frame.waiting}
                                            </motion.code>
                                        )}
                                        <small>
                                            {active ? (phase === 'Return' ? 'Returning' : 'Active') : 'Waiting'}
                                        </small>
                                    </motion.button>
                                );
                            })}
                        </AnimatePresence>
                    </div>
                </section>
                <section>{children}</section>
            </div>
        </>
    );
}

export function VariableValue({
    name,
    step,
    previous,
}: {
    name: string;
    step: ExecutionStep;
    previous?: ExecutionStep;
}) {
    const id = step.heap?.roots[name];
    const array = id && step.heap?.objects.find((o) => o.id === id && o.kind === 'array');
    const before = previous?.heap?.objects.find((o) => o.id === id);
    if (array && array.entries.length)
        return (
            <div className="vz-value-cells">
                {array.entries.map(([field, value]) => {
                    const old = before?.entries.find(([k]) => k === field)?.[1];
                    return (
                        <code
                            key={field}
                            className={before && old !== value ? 'vz-updated' : ''}
                            title={old && old !== value ? 'Previously ' + old : undefined}
                        >
                            <small>{field}</small>
                            <b key={value}>{value}</b>
                        </code>
                    );
                })}
                {array.partial && '…'}
            </div>
        );
    const value = String(step.variables[name]);
    const old =
        previous && Object.prototype.hasOwnProperty.call(previous.variables, name)
            ? String(previous.variables[name])
            : undefined;
    return (
        <code>
            {old !== undefined && old !== value && (
                <>
                    <del>{old}</del> →{' '}
                </>
            )}
            <b key={value}>{value}</b>
        </code>
    );
}
