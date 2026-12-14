import { Link } from 'react-router-dom';
import { useState } from 'react';
import { course } from './course';
import { Icon } from './Art';
import { Modal } from './Guide';
import { load, type RecordEntry } from './progress';
import { chain, incidents, name, phases, ticks, type Design, type Lesson, type Report, type Work } from './model';

export function Workload({ w }: { w: Work }) {
    const notes = [
        w.edge && w.edge + '% public edge hits',
        w.cached && w.cached + '% cache hits',
        w.reads && w.reads + '% replica reads',
        w.hot && w.hot + '% on one partition',
        w.noise && '+' + w.noise + ' unwanted rps at peak',
        w.async && 'Background jobs allowed',
    ].filter(Boolean);
    return (
        <>
            <div className="ac-tag">Traffic · requests / sec</div>
            <div className="ac-stages">
                {phases.map((p, i) => (
                    <div key={p}>
                        <small>{p}</small>
                        <strong>{w.traffic[i]}</strong>
                        <i style={{ width: (100 * w.traffic[i]) / Math.max(...w.traffic) + '%' }} />
                    </div>
                ))}
            </div>
            <p>
                <b>{name(w.store)}</b> · {w.async ? 'Can reply early' : 'Immediate result'}
            </p>
            {!!notes.length && <p>{notes.join(' · ')}</p>}
            {w.incident !== 'none' && (
                <div className="ac-tip">
                    <b>At peak</b> · {incidents[w.incident]}
                </div>
            )}
        </>
    );
}

export function LabSettings({
    w,
    close,
    apply,
}: {
    w: Work;
    close: () => void;
    apply: (w: Work, d?: Design) => void;
}) {
    const [copy, select] = useState('');
    const keys = ['edge', 'cached', 'reads', 'hot', 'noise', 'latency', 'budget'] as const;
    const fields = [
        'CDN hits (%)',
        'Cache hits (%)',
        'Replica reads (%)',
        'Hottest shard (%)',
        'Extra peak rps',
        'p95 limit (ms)',
        'Budget (credits)',
    ];
    return (
        <Modal title="Lab settings" close={close}>
            <form
                className="ac-settings"
                onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    const work: Work = {
                        ...w,
                        traffic: [+form.get('Normal')!, +form.get('Peak')!, +form.get('Recovery')!],
                        store: form.get('store') as Work['store'],
                        incident: form.get('incident') as Work['incident'],
                        async: form.has('async'),
                    };
                    keys.forEach((k) => (work[k] = Number(form.get(k))));
                    apply(work);
                }}
            >
                {phases.map((p, i) => (
                    <label key={p}>
                        {p} rps
                        <input name={p} type="number" required min={1} max={5000} defaultValue={w.traffic[i]} />
                    </label>
                ))}
                <label>
                    Storage
                    <select name="store" defaultValue={w.store}>
                        <option value="db">Database</option>
                        <option value="search">Search index</option>
                        <option value="files">Object store</option>
                    </select>
                </label>
                {keys.map((k, i) => (
                    <label key={k}>
                        {fields[i]}
                        <input
                            name={k}
                            type="number"
                            required
                            min={i > 4 ? 1 : 0}
                            max={i < 4 ? 100 : 5000}
                            defaultValue={w[k]}
                        />
                    </label>
                ))}
                <label>
                    Peak failure
                    <select name="incident" defaultValue={w.incident}>
                        {Object.entries(incidents).map(([key, title]) => (
                            <option key={key} value={key}>
                                {title}
                            </option>
                        ))}
                    </select>
                </label>
                <label>
                    <input type="checkbox" name="async" defaultChecked={w.async} /> Allow background jobs
                </label>
                <button className="ac-btn ac-primary">Apply settings</button>
            </form>
            <p>
                Only installed pools use the settings above. Some combinations may be impossible. Try a tighter
                budget or a larger peak.
            </p>
            <h3>Copy a course design</h3>
            <p>Replace the lab with a mission’s traffic and your latest draft. The original stays intact.</p>
            <div className="ac-settings">
                <select aria-label="Copy mission" value={copy} onChange={(e) => select(e.target.value)}>
                    <option value="">Choose a mission</option>
                    {course.map((l) => (
                        <option key={l.id} value={l.id}>
                            {l.title}
                        </option>
                    ))}
                </select>
                <button
                    className="ac-btn"
                    disabled={!copy}
                    onClick={() => {
                        const l = course.find((l) => l.id === copy)!;
                        apply(l.work, load(l.id)?.design || chain(l.starter));
                    }}
                >
                    Copy to lab
                </button>
            </div>
        </Modal>
    );
}

export function Goals({ w, r, cost }: { w: Work; r?: Report; cost: number }) {
    const rows = [
        ['Delivery', '100%', r && r.delivered + '/' + r.total, r && r.delivered === r.total],
        [
            'p95 time',
            '≤ ' + w.latency + ' ms',
            r && (r.delivered ? r.latency + ' ms' : '—'),
            r && r.delivered > 0 && r.latency <= w.latency,
        ],
        ['Budget', '≤ ' + w.budget + ' cr', cost + ' cr', cost <= w.budget],
    ] as const;
    return (
        <div className="ac-goals">
            {rows.map(([key, target, value, ok]) => (
                <div key={key} className={ok === undefined ? '' : ok ? 'ac-ok' : 'ac-warn'}>
                    <span>{ok === undefined ? '☆' : ok ? '★' : '×'}</span>
                    <span>{key}</span>
                    <b>{value}</b>
                    <small>{target}</small>
                </div>
            ))}
        </div>
    );
}
export function Results({
    report: r,
    previous,
    lesson: l,
    seek,
}: {
    report: Report;
    previous: RecordEntry['last'];
    lesson: Lesson;
    seek: (i: number) => void;
}) {
    const next = course[course.indexOf(l) + 1];
    return (
        <>
            <div className="ac-row">
                <div className="ac-tag">Test report</div>
                <b className={r.pass ? 'ac-ok' : 'ac-warn'}>{r.stars} / 3 ★</b>
            </div>
            <h2 role="status">{r.pass ? 'All targets met' : 'Try another design'}</h2>
            <p>
                {r.lost} dropped · {r.pending} waiting at the end
            </p>
            <p>{r.pass && l.takeaway ? l.takeaway : r.advice}</p>
            <button className="ac-link" onClick={() => seek(r.critical)}>
                <Icon i="bars" />
                Inspect second {r.critical + 1} · {name(r.worst)}
            </button>
            {previous && (
                <p className="ac-prior">
                    Previous run · {previous.delivered}/{previous.total} delivered · {previous.latency} ms ·{' '}
                    {previous.cost} cr
                </p>
            )}
            {r.pass && l.id !== 'lab' && (
                <Link className="ac-btn ac-primary" to={next ? '/architect/' + next.id : '/architect'}>
                    {next ? 'Next mission' : 'Return to course'}
                    <Icon i="next" />
                </Link>
            )}
        </>
    );
}
interface PlaybackProps {
    report: Report;
    index: number;
    work: Work;
    playing: boolean;
    finished: boolean;
    trace: () => void;
    toggle: () => void;
    seek: (i: number) => void;
    finish: () => void;
}
export function Playback({
    report: r,
    index: t,
    work: w,
    playing,
    finished,
    toggle,
    seek,
    finish,
    trace,
}: PlaybackProps) {
    const f = r.frames[t];
    return (
        <div className="ac-playback">
            <div className="ac-row">
                <div className="ac-group">
                    <button className="ac-btn" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}>
                        <Icon i={playing ? 'pause' : 'play'} />
                    </button>
                    <b>
                        {t + 1}s · {phases[f.phase]}
                    </b>
                </div>
                {!finished && (
                    <button className="ac-link" onClick={finish}>
                        Skip to report <Icon i="skip" />
                    </button>
                )}
                {finished && <small>Replay · 24 seconds</small>}
            </div>
            <div className="ac-timeline">
                {r.frames.map((s, i) => (
                    <button
                        key={i}
                        onClick={() => seek(i)}
                        aria-label={'Inspect second ' + (i + 1)}
                        aria-pressed={i === t}
                        title={'Second ' + (i + 1) + ' · ' + s.incoming + ' rps · ' + s.dropped + ' dropped'}
                    >
                        <i
                            style={{
                                height: Math.max(15, (100 * s.incoming) / Math.max(...w.traffic)) + '%',
                                background: s.dropped ? 'var(--warn)' : s.pending ? 'var(--gold)' : 'var(--ok)',
                            }}
                        />
                    </button>
                ))}
            </div>
            <input
                className="ac-range"
                aria-label="Replay position"
                type="range"
                min={1}
                max={ticks}
                value={t + 1}
                onChange={(e) => seek(+e.target.value - 1)}
            />
            <div className="ac-stats">
                <button className="ac-link" onClick={trace}>
                    <Icon i="wire" size={15} />
                    Trace second {t + 1}
                </button>
                <span>
                    <b>{f.incoming}</b> in
                </span>
                <span>
                    <b>{f.finished}</b> finished
                </span>
                <span>
                    <b>{f.pending}</b> waiting
                </span>
                <span className={f.dropped ? 'ac-warn' : ''}>
                    <b>{f.dropped}</b> dropped
                </span>
                <span>
                    <b>{f.latency || '—'}</b> ms slowest
                </span>
            </div>
            {f.phase === 1 && (w.incident !== 'none' || w.noise > 0) && (
                <small className="ac-warn">
                    {incidents[w.incident]}
                    {w.noise ? ' · +' + w.noise + ' extra rps' : ''}
                </small>
            )}
        </div>
    );
}
