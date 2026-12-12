import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, Brief, Lobby, message, modeLabel, Session } from './api';
import './arena.css';
const Workspace = lazy(() => import('./Workspace'));

function StackArt() {
    return (
        <svg viewBox="0 0 330 204" aria-hidden="true" className="ar-art">
            <defs>
                <pattern
                    id="ar-grid"
                    patternUnits="userSpaceOnUse"
                    width="18"
                    height="18"
                >
                    <circle cx="9" cy="9" r=".9" fill="#736c66" />
                </pattern>
            </defs>
            <rect width="330" height="204" fill="url(#ar-grid)" />
            {[2, 1, 0].map((i) => (
                <g
                    key={i}
                    transform={'translate(0 ' + i * 28 + ')'}
                    strokeLinejoin="round"
                >
                    <path
                        d="M57 71 L161 17 274 71 274 86 170 141 57 86Z"
                        stroke={i ? '#887d70' : '#ffb680'}
                        fill={i ? '#292733' : '#aa471e'}
                    />
                    <path
                        d="M57 71 L161 17 274 71 170 126Z"
                        stroke={i ? '#aca598' : '#ffd2ac'}
                        fill={i ? '#39353b' : '#ff844f'}
                    />
                    <path
                        d="M72 88l13 6m7 3 7 3"
                        stroke="#ffe6cb"
                        strokeWidth="3"
                    />
                </g>
            ))}
            <path
                d="M147 53l-27 12 26 13m40-15 25 13-26 13m-11-43-17 49"
                fill="none"
                stroke="#311f19"
                strokeWidth="6"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function Catalogue({
    data,
    open,
}: {
    data: Lobby;
    open: (b: Brief, mode: string) => void;
}) {
    const [filter, setFilter] = useState(''),
        [level, setLevel] = useState(''),
        [lang, setLang] = useState('');
    const [mode, setMode] = useState('learn');
    const [history, setHistory] = useState(false);
    const cases = data.cases.filter(
        (c) =>
            (!level || level === c.difficulty) &&
            (!lang || lang === c.language) &&
            [c.title, c.track, c.ticket]
                .join(' ')
                .toLowerCase()
                .includes(filter.trim().toLowerCase()),
    );
    const passed = new Set(
        data.history
            .filter((h) => h.score === 100 && h.number)
            .map((h) => h.number),
    );
    const pending = data.history.find((h) => h.score === null);
    const name = (id: number) =>
        data.cases.find((c) => c.id === id)?.title || 'DSA warm-up';
    const best = (id: number) =>
        Math.max(
            -1,
            ...data.history
                .filter((h) => h.number === id)
                .map((h) => h.score ?? -1),
        );
    const tracks = [...new Set(cases.map((c) => c.track))];
    return (
        <div className="ar-wrap">
            <header className="ar-bar">
                <Link to="/learn">← SocraticDev</Link>
                <span className="ar-spacer" />
                <button onClick={() => setHistory(!history)}>
                    {history ? 'Problem library' : 'Attempt history'} ·{' '}
                    {data.history.length}
                </button>
            </header>
            <section className="ar-hero">
                <div>
                    <div className="ar-label">
                        SOCRATICDEV &nbsp; / &nbsp; PRACTICE LAB
                    </div>
                    <h1>
                        AI Interview <em>Arena</em>
                    </h1>
                    <p>
                        Trace a bug, repair the repository and defend your
                        patch.
                        <br />
                        Work independently or ask Gemini Flash for a second
                        opinion.
                    </p>
                    <div className="ar-line">
                        <progress value={passed.size} max={data.cases.length} />
                        <small>
                            {passed.size} / {data.cases.length} mastered · last
                            100 attempts
                        </small>
                    </div>
                </div>
                <StackArt />
            </section>
            {!data.runner && (
                <p className="ar-warn">
                    Execution is disabled. Start the API with
                    ARENA_RUNNER=docker and the two pinned images.
                </p>
            )}
            {history ? (
                <>
                    <h2>Attempt history</h2>
                    <p>
                        Last 100 attempts on this browser. Clearing browser
                        storage removes access.
                    </p>
                    {data.history.map((h) => (
                        <Link
                            className="ar-row"
                            key={h.id}
                            to={'/arena/' + h.id}
                        >
                            <strong>{name(h.number)}</strong>
                            <span>{modeLabel[h.mode]}</span>
                            <small>
                                {new Date(h.started * 1000).toLocaleString()}
                            </small>
                            <b>
                                {h.score === null
                                    ? 'Resume →'
                                    : h.score + ' / 100'}
                            </b>
                        </Link>
                    ))}
                    {!data.history.length && (
                        <p>Choose a challenge in the library to start.</p>
                    )}
                </>
            ) : (
                <>
                    {pending && (
                        <Link className="ar-resume" to={'/arena/' + pending.id}>
                            Continue · {name(pending.number)} →
                        </Link>
                    )}
                    <div className="ar-modes">
                        {[
                            ['learn', 'Learn', 'Untimed · hint available'],
                            [
                                'interview',
                                'Interview',
                                '60 min · independent repair',
                            ],
                            ['mock', 'Mock loop', '20 min DSA + 60 min repair'],
                        ].map(([id, title, description]) => (
                            <button
                                key={id}
                                aria-pressed={mode === id}
                                onClick={() => setMode(id)}
                            >
                                <b>{title}</b>
                                <small>{description}</small>
                            </button>
                        ))}
                    </div>
                    <div className="ar-tools">
                        <h2>Challenge library</h2>
                        <span className="ar-spacer" />
                        <input
                            aria-label="Search challenges"
                            type="search"
                            placeholder="Search problems or topics"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                        />
                        <select
                            aria-label="Language"
                            value={lang}
                            onChange={(e) => setLang(e.target.value)}
                        >
                            <option value="">All languages</option>
                            <option>Python</option>
                            <option>TypeScript</option>
                        </select>
                        <select
                            aria-label="Difficulty"
                            value={level}
                            onChange={(e) => setLevel(e.target.value)}
                        >
                            <option value="">All levels</option>
                            <option>Intro</option>
                            <option>Intermediate</option>
                            <option>Advanced</option>
                        </select>
                    </div>
                    {!cases.length && (
                        <p>No matches. Try another topic or language.</p>
                    )}
                    {tracks.map((track) => (
                        <section className="ar-group" key={track}>
                            <h3>{track}</h3>
                            {cases
                                .filter((c) => c.track === track)
                                .map((c) => (
                                    <button
                                        key={c.id}
                                        className="ar-row"
                                        onClick={() => open(c, mode)}
                                    >
                                        <small>
                                            {String(c.id).padStart(2, '0')}
                                        </small>
                                        <strong>{c.title}</strong>
                                        <span>{c.language}</span>
                                        <span className={c.difficulty}>
                                            {c.difficulty}
                                        </span>
                                        <b>
                                            {best(c.id) >= 0
                                                ? best(c.id) + ' pts'
                                                : ''}{' '}
                                            →
                                        </b>
                                    </button>
                                ))}
                        </section>
                    ))}
                </>
            )}
        </div>
    );
}

export default function Arena() {
    const { attempt } = useParams(),
        nav = useNavigate();
    const [data, setData] = useState<Lobby>(),
        [session, setSession] = useState<Session>(),
        [error, setError] = useState(''),
        [busy, setBusy] = useState(false);
    const [choice, setChoice] = useState<{ brief: Brief; mode: string }>();
    useEffect(() => {
        let active = true;
        setError('');
        setData(undefined);
        setSession(undefined);
        setChoice(undefined);
        const load = attempt
            ? api<Session>('/' + attempt).then((s) => active && setSession(s))
            : api<Lobby>('').then((d) => active && setData(d));
        load.catch((e) => active && setError(message(e)));
        return () => {
            active = false;
        };
    }, [attempt]);
    async function start(number: number, mode: string) {
        setBusy(true);
        setError('');
        try {
            const s = await api<Session>('', {
                number: mode === 'mock' ? 0 : number,
                mode: mode === 'mock' ? 'warmup' : mode,
            });
            if (mode === 'mock')
                localStorage.setItem('arena.next.' + s.id, String(number));
            nav('/arena/' + s.id);
        } catch (e) {
            setError(message(e));
        } finally {
            setBusy(false);
        }
    }
    const loading = (
        <div className="ar-wrap">
            <p>Opening workspace…</p>
        </div>
    );
    return (
        <main className="arena">
            {error && !choice && (
                <div className="ar-wrap">
                    <p className="ar-warn">{error}</p>
                    <Link to="/arena">Library</Link> ·{' '}
                    <button onClick={() => location.reload()}>Retry</button>
                </div>
            )}
            {attempt ? (
                session?.id === attempt ? (
                    <Suspense fallback={loading}>
                        <Workspace
                            key={attempt}
                            initial={session}
                            onNext={(n) => start(n, 'interview')}
                            busy={busy}
                        />
                    </Suspense>
                ) : (
                    !error && loading
                )
            ) : data ? (
                <Catalogue
                    data={data}
                    open={(brief, mode) => setChoice({ brief, mode })}
                />
            ) : (
                !error && loading
            )}
            {choice && (
                <div className="ar-shade">
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-label="Start challenge"
                        className="ar-dialog"
                    >
                        <div className="ar-label">
                            {choice.brief.track} / {choice.brief.language}
                        </div>
                        <h2>{choice.brief.title}</h2>
                        <p>{choice.brief.ticket}</p>
                        <p>
                            {choice.mode === 'learn'
                                ? 'No time limit. Includes a hint.'
                                : (choice.mode === 'mock'
                                      ? 'Begin with a 20-minute Python DSA warm-up without AI. Then start your '
                                      : 'You have ') +
                                  '60-minute repair. Time continues if you leave. At expiry only your last server save can be graded.'}
                        </p>
                        <small>
                            Your code and notes are stored on the server. This
                            browser holds the key to your history.
                        </small>
                        {error && <p className="ar-warn">{error}</p>}
                        <div className="ar-line">
                            <button
                                onClick={() => {
                                    setChoice(undefined);
                                    setError('');
                                }}
                            >
                                Cancel
                            </button>
                            <button
                                className="ar-primary"
                                disabled={busy}
                                onClick={() =>
                                    start(choice.brief.id, choice.mode)
                                }
                            >
                                Start{' '}
                                {choice.mode === 'mock'
                                    ? 'mock loop'
                                    : 'challenge'}{' '}
                                →
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </main>
    );
}
