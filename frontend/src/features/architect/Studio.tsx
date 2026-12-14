import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ThemeToggle from '../../components/ThemeToggle';
import {
    bill,
    blocks,
    chain,
    kinds,
    max,
    min,
    name,
    price,
    simulate,
    ticks,
    validate,
    type Design,
    type Kind,
    type Lesson,
    type Report,
} from './model';
import { course, lab, num, suites } from './course';
import { load, save, type RecordEntry } from './progress';
import { Icon, Part } from './Art';
import { Board } from './Board';
import { Trace } from './Trace';
import { Guide, Modal } from './Guide';
import { Goals, LabSettings, Playback, Results, Workload } from './Panels';

type Snapshot = Pick<RecordEntry, 'design' | 'work'>;
interface Trial {
    report: Report;
    previous: RecordEntry['last'];
    index: number;
    playing: boolean;
    finished: boolean;
}
export function Studio({ lesson: l }: { lesson: Lesson }) {
    const isLab = l === lab;
    const suite = suites.find((s) => s.lessons.includes(l));
    const index = course.indexOf(l);
    const [entry, setEntry] = useState<RecordEntry>(() => {
        const saved = load(l.id);
        return {
            ...saved,
            design: saved?.design || chain(l.starter),
            work: isLab && saved ? saved.work : l.work,
        };
    });
    const { design: d, work: w } = entry;
    const history = useRef<Snapshot[]>([]);
    const [selected, choose] = useState<Kind>();
    const [popup, show] = useState<'guide' | 'settings' | 'trace'>();
    const [trial, setTrial] = useState<Trial>();
    const [brief, readBrief] = useState(false);
    const [message, notify] = useState('');
    const [stored, setStored] = useState(true);
    const side = useRef<HTMLElement>(null);
    const stage = useRef<HTMLDivElement>(null);
    const locked = !!trial && !trial.finished;
    const issue = validate(d, w);
    const cost = bill(d);
    const frame = trial?.report.frames[trial.index];
    const result = trial?.finished ? trial.report : undefined;
    const unit = selected && d.pools[selected];
    const meter = selected && frame?.meters[selected];
    const available = kinds.filter(
        (k) =>
            k !== 'client' &&
            (isLab ||
                d.pools[k] ||
                {
                    app: true,
                    lb: true,
                    db: true,
                    files: true,
                    search: true,
                    queue: w.async,
                    worker: w.async,
                    gate: w.noise,
                    cache: w.cached,
                    replica: w.reads,
                    cdn: w.edge,
                    shard: w.store === 'db' && Math.max(...w.traffic) > 140,
                }[k])
    );
    useEffect(() => {
        setStored(save(l.id, entry));
        if (!isLab) save('recent', l.id);
    }, [entry, l.id, isLab]);
    useEffect(() => {
        if (!trial?.playing) return;
        const timer = window.setTimeout(() => {
            const index = trial.index + 1;
            const end = index === ticks - 1;
            setTrial({ ...trial, index, playing: !end, finished: end || trial.finished });
        }, 260);
        return () => window.clearTimeout(timer);
    }, [trial]);
    useEffect(() => {
        if (!result) return;
        const { cost, stars, total, latency, delivered, pass } = result;
        setEntry((old) => ({
            ...old,
            last: { cost, stars, total, latency, delivered },
            best: pass ? Math.min(cost, old.best ?? Infinity) : old.best,
        }));
        if (window.innerWidth <= 900 || side.current!.getBoundingClientRect().top < -40)
            side.current?.scrollIntoView({ block: 'start' });
    }, [result]);
    function change(design: Design, work = w, undo = false) {
        if (locked) return;
        if (!undo) history.current = [...history.current.slice(-39), { design: d, work: w }];
        setEntry((old) => ({ ...old, design, work }));
        setTrial(undefined);
        notify('');
        if (selected && !design.pools[selected]) choose(undefined);
    }
    function seek(index: number) {
        if (!trial) return;
        setTrial({ ...trial, playing: false, index, finished: trial.finished || index === ticks - 1 });
        if (!popup) stage.current?.scrollIntoView({ block: 'nearest' });
    }
    function add(k: Kind, pos?: { x: number; y: number }) {
        if (locked || !available.includes(k)) return;
        choose(k);
        if (d.pools[k]) return;
        change({
            ...d,
            pools: { ...d.pools, [k]: min(k) },
            positions: pos ? { ...d.positions, [k]: pos } : d.positions,
        });
    }
    function remove(k: Kind) {
        const pools = { ...d.pools },
            positions = { ...d.positions };
        delete pools[k];
        delete positions[k];
        change({ pools, positions, links: d.links.filter(([a, b]) => a !== k && b !== k) });
    }
    function run() {
        if (issue || locked) return;
        choose(undefined);
        readBrief(false);
        notify('');
        setTrial({ report: simulate(d, w), index: 0, playing: true, finished: false, previous: entry.last });
        requestAnimationFrame(() => stage.current?.scrollIntoView({ block: 'nearest' }));
    }
    function undo() {
        const prev = history.current.pop();
        if (prev) change(prev.design, prev.work, true);
    }
    return (
        <>
            <header className="ac-row ac-header">
                <div className="ac-group">
                    <Link className="ac-back" to="/architect">
                        <Icon i="back" />
                        Course
                    </Link>
                    <span className="ac-crumb">{suite ? suite.title : 'Free lab'}</span>
                </div>
                <div className="ac-group">
                    {!isLab && (
                        <Link className="ac-link ac-lab" to="/architect/lab">
                            <Icon i="lab" />
                            Free lab
                        </Link>
                    )}
                    <button className="ac-btn" onClick={() => show('guide')}>
                        <Icon i="book" />
                        Guide
                    </button>
                    <ThemeToggle />
                </div>
            </header>
            <main className="ac-studio">
                <aside className="ac-panel ac-brief" ref={side}>
                    <div className="ac-row">
                        <div className="ac-tag">
                            {isLab ? 'Sandbox' : 'Mission ' + num(index) + ' / ' + course.length}
                        </div>
                        {!isLab && (
                            <div className="ac-group">
                                {index > 0 && (
                                    <Link
                                        className="ac-icon"
                                        aria-label="Previous mission"
                                        to={'/architect/' + course[index - 1].id}
                                    >
                                        <Icon i="back" />
                                    </Link>
                                )}
                                {course[index + 1] && (
                                    <Link
                                        className="ac-icon"
                                        aria-label="Next mission"
                                        to={'/architect/' + course[index + 1].id}
                                    >
                                        <Icon i="next" />
                                    </Link>
                                )}
                            </div>
                        )}
                    </div>
                    <h1>{l.title}</h1>
                    {result && (
                        <div className="ac-tabs">
                            <button aria-pressed={!brief} onClick={() => readBrief(false)}>
                                Report
                            </button>
                            <button aria-pressed={brief} onClick={() => readBrief(true)}>
                                Brief
                            </button>
                        </div>
                    )}
                    {result && !brief ? (
                        <Results report={result} lesson={l} previous={trial?.previous} seek={seek} />
                    ) : (
                        <>
                            <p>{l.brief}</p>
                            {isLab && (
                                <button className="ac-btn" disabled={locked} onClick={() => show('settings')}>
                                    <Icon i="lab" />
                                    Edit workload
                                </button>
                            )}
                            <Workload w={w} />
                        </>
                    )}
                    <div className="ac-row">
                        <div className="ac-tag">Targets</div>
                        {entry.best && <small className="ac-ok">Best · {entry.best} cr</small>}
                    </div>
                    <Goals cost={cost} r={result} w={w} />
                    {!isLab && (
                        <details className="ac-hint" open={index === 0 || undefined}>
                            <summary>Mission hint</summary>
                            <p>{l.hint}</p>
                        </details>
                    )}
                    <button className="ac-link" onClick={() => show('guide')}>
                        <Icon i="book" />
                        {isLab ? 'How to play' : 'Open suite guide'}
                    </button>
                    {!stored && <p role="alert">Browser storage unavailable. Drafts only last this session.</p>}
                </aside>
                <section className="ac-editor" aria-label="Design studio">
                    <div className="ac-panel ac-tray">
                        <div className="ac-row">
                            <div className="ac-tag">Building blocks</div>
                            <small>Tap or drag to add · cr per unit</small>
                        </div>
                        <div>
                            {available.map((k) => (
                                <button
                                    key={k}
                                    className={selected === k ? 'chosen' : ''}
                                    disabled={locked && !d.pools[k]}
                                    draggable={!locked && !d.pools[k]}
                                    onDragStart={(e) => e.dataTransfer.setData('application/architect', k)}
                                    onClick={() => (locked ? choose(k) : add(k))}
                                    title={blocks[k][4]}
                                    aria-label={(d.pools[k] ? 'Select ' : 'Add ') + name(k)}
                                >
                                    <Part kind={k} size={34} />
                                    <span>
                                        {name(k)}
                                        <small>
                                            {blocks[k][1]} cr {d.pools[k] ? '· ×' + d.pools[k] : ''}
                                        </small>
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                    {selected && unit && (
                        <section className="ac-panel ac-inspector">
                            <div className="ac-row">
                                <div className="ac-group">
                                    <Part kind={selected} size={38} />
                                    <b>{name(selected)}</b>
                                    <small>{price(d.pools, selected)} cr</small>
                                </div>
                                <div className="ac-group">
                                    {max(selected) > 1 && (
                                        <>
                                            <button
                                                className="ac-icon"
                                                aria-label="Decrease units"
                                                disabled={locked || unit <= min(selected)}
                                                onClick={() =>
                                                    change({ ...d, pools: { ...d.pools, [selected]: unit - 1 } })
                                                }
                                            >
                                                <Icon i="minus" />
                                            </button>
                                            <b>{unit}</b>
                                            <button
                                                className="ac-icon"
                                                aria-label="Increase units"
                                                disabled={locked || unit >= max(selected)}
                                                onClick={() =>
                                                    change({ ...d, pools: { ...d.pools, [selected]: unit + 1 } })
                                                }
                                            >
                                                <Icon i="plus" />
                                            </button>
                                        </>
                                    )}
                                    {selected !== 'client' && (
                                        <button
                                            className="ac-icon"
                                            aria-label="Remove block"
                                            disabled={locked}
                                            onClick={() => remove(selected)}
                                        >
                                            <Icon i="trash" />
                                        </button>
                                    )}
                                    <button
                                        className="ac-icon"
                                        aria-label="Close inspector"
                                        onClick={() => choose(undefined)}
                                    >
                                        <Icon i="close" />
                                    </button>
                                </div>
                            </div>
                            <p>{blocks[selected][4]}</p>
                            {meter && (
                                <p>
                                    Input {meter.input} ·{' '}
                                    {meter.offline
                                        ? 'Offline'
                                        : meter.capacity
                                          ? 'Capacity ' + meter.capacity
                                          : 'Handled early ' + meter.saved}{' '}
                                    · Dropped {meter.lost}
                                </p>
                            )}
                        </section>
                    )}
                    <div ref={stage} className="ac-panel ac-stage">
                        <div className="ac-row ac-tools">
                            <button
                                className="ac-btn"
                                disabled={locked || !Object.keys(d.pools).some((k) => k !== 'client')}
                                onClick={() => change({ ...d, links: chain(d.pools).links })}
                            >
                                <Icon i="wire" />
                                Wire route
                            </button>
                            <div className="ac-group">
                                <button
                                    className="ac-icon"
                                    disabled={locked}
                                    title="Arrange"
                                    aria-label="Arrange"
                                    onClick={() => change({ ...d, positions: {} })}
                                >
                                    <Icon i="grid" />
                                </button>
                                <button
                                    className="ac-icon"
                                    disabled={locked || !history.current.length}
                                    aria-label="Undo"
                                    title="Undo"
                                    onClick={undo}
                                >
                                    <Icon i="undo" />
                                </button>
                                <button
                                    className="ac-icon"
                                    disabled={locked}
                                    title="Reset starter"
                                    aria-label="Reset starter"
                                    onClick={() => change(chain(l.starter), l.work)}
                                >
                                    <Icon i="reset" />
                                </button>
                            </div>
                            <button className="ac-btn ac-primary" disabled={locked || !!issue} onClick={run}>
                                <Icon i="play" />
                                {locked ? 'Testing' : trial ? 'Run again' : 'Run test'}
                            </button>
                        </div>
                        <Board
                            design={d}
                            selected={selected}
                            playing={!!trial?.playing}
                            frame={frame}
                            choose={choose}
                            edit={change}
                            notify={notify}
                            locked={locked}
                            add={add}
                        />
                        <div className="ac-status" role="status">
                            <Icon i={message || issue ? 'info' : 'check'} />
                            {message ||
                                issue ||
                                (trial
                                    ? 'Select a block to inspect its traffic.'
                                    : 'Ready for 24 seconds of traffic. Select a block to resize it.')}
                        </div>
                        {trial && (
                            <Playback
                                trace={() => {
                                    seek(trial.index);
                                    show('trace');
                                }}
                                report={trial.report}
                                index={trial.index}
                                work={w}
                                playing={trial.playing}
                                finished={trial.finished}
                                toggle={() =>
                                    setTrial({
                                        ...trial,
                                        index: trial.index === ticks - 1 ? 0 : trial.index,
                                        playing: !trial.playing,
                                    })
                                }
                                seek={seek}
                                finish={() => seek(ticks - 1)}
                            />
                        )}
                    </div>
                </section>
            </main>
            {popup === 'trace' && frame && trial && (
                <Modal title="Follow the traffic" close={() => show(undefined)}>
                    <div className="ac-row">
                        <button className="ac-btn" disabled={!trial.index} onClick={() => seek(trial.index - 1)}>
                            <Icon i="back" />
                            Previous
                        </button>
                        <button
                            className="ac-btn"
                            disabled={trial.index === ticks - 1}
                            onClick={() => seek(trial.index + 1)}
                        >
                            Next
                            <Icon i="next" />
                        </button>
                    </div>
                    <Trace index={trial.index} frame={frame} design={d} work={w} />
                </Modal>
            )}
            {popup === 'guide' && <Guide suite={suite} lesson={l} close={() => show(undefined)} />}
            {popup === 'settings' && (
                <LabSettings
                    w={w}
                    close={() => show(undefined)}
                    apply={(work, design) => {
                        change(design || d, work);
                        show(undefined);
                    }}
                />
            )}
        </>
    );
}
