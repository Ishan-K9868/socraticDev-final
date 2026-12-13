import { useCallback, useEffect, useRef, useState } from 'react';
import { Explorer } from '../graph/GraphPanel';
import type { Data } from '../graph/model';
import { Link } from 'react-router-dom';
import { DiffEditor } from '@monaco-editor/react';
import Editor from '../editor/LocalEditor';
import {
    api,
    Draft,
    message,
    modeLabel,
    request,
    Result,
    Session,
} from './api';

function Chat({
    s,
    file,
    content,
    selection,
}: {
    s: Session;
    file: string;
    content: string;
    selection: string;
}) {
    const [text, setText] = useState(''),
        [sending, setSending] = useState(false),
        [attached, setAttached] = useState(false);
    const [lines, setLines] = useState<string[]>([]);
    const end = useRef<HTMLDivElement>(null);
    const abort = useRef<AbortController>();
    useEffect(() => () => abort.current?.abort(), []);
    useEffect(() => {
        end.current?.scrollIntoView({ block: 'nearest' });
    }, [lines]);
    async function send() {
        if (!text.trim() || sending) return;
        setSending(true);
        setText('');
        const history = [...lines, text];
        setLines([...history, 'Thinking…']);
        abort.current = new AbortController();
        try {
            const context = JSON.stringify({
                history: lines.slice(-6).map((v) => v.slice(0, 800)),
                file: attached ? file : undefined,
                source: attached
                    ? (selection || content).slice(0, 9000)
                    : undefined,
            }).slice(0, 16000);
            const r = await request(
                '/' + s.id + '/chat',
                { question: text, context },
                'POST',
                abort.current.signal,
            );
            const reader = r
                .body!.pipeThrough(new TextDecoderStream())
                .getReader();
            let answer = '';
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                answer += value;
                setLines([...history, answer]);
            }
        } catch (e) {
            setLines([...history, message(e)]);
        } finally {
            setSending(false);
        }
    }
    return (
        <section className="ar-chat">
            <h3>✦ Gemini Flash</h3>
            {!s.assistant ? (
                <p>
                    {s.mode === 'warmup'
                        ? 'Work independently during the warm-up.'
                        : 'Chat requires GEMINI_API_KEY on the API server. You can still solve and submit independently.'}
                </p>
            ) : (
                <>
                    <div className="ar-chatlog">
                        <small>
                            Chat only. Your ticket, recent messages and any
                            attached code go to Gemini. Verify suggestions
                            before submitting.
                        </small>
                        {lines.map((v, i) => (
                            <div key={i}>
                                <b>{i % 2 ? 'Flash' : 'You'}</b>
                                <pre>{v}</pre>
                            </div>
                        ))}
                        <div ref={end} />
                    </div>
                    <label>
                        <input
                            type="checkbox"
                            checked={attached}
                            onChange={(e) => setAttached(e.target.checked)}
                        />{' '}
                        Attach {selection ? 'selection' : file} · up to 9k chars
                    </label>
                    <textarea
                        value={text}
                        maxLength={2500}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Ask about the failure…"
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                void send();
                            }
                        }}
                    />
                    <button disabled={sending || !text.trim()} onClick={send}>
                        {sending ? 'Thinking…' : 'Send →'}
                    </button>
                </>
            )}
        </section>
    );
}

function Checks({ rows }: { rows: Result[] }) {
    return (
        <>
            {rows.map((r, i) => (
                <details key={i} open={!r.passed}>
                    <summary className={r.passed ? 'ar-pass' : 'ar-fail'}>
                        {r.passed ? '✓' : '×'} {r.kind} check {i + 1}
                    </summary>
                    <pre>
                        Input {JSON.stringify(r.input)}
                        {'\n'}Expect {JSON.stringify(r.expected)}
                        {'\n'}Actual {r.error || JSON.stringify(r.value)}
                    </pre>
                </details>
            ))}
        </>
    );
}

export default function Workspace({
    initial,
    onNext,
    busy,
}: {
    initial: Session;
    onNext: (n: number) => void;
    busy: boolean;
}) {
    const [s, setS] = useState(initial),
        c = s.challenge;
    const [draft, setDraft] = useState(s.draft);
    const files = Object.keys(c.files);
    const jump = useRef<number>();
    const graph = useRef<HTMLDialogElement>(null);
    const [map, setMap] = useState<Data>();
    const [graphError, setGraphError] = useState('');
    async function explore() {
        graph.current?.showModal();
        setGraphError('');
        setMap(undefined);
        try {
            if (!locked) await flush();
            setMap(await api<Data>(url + '/graph'));
        } catch (e) {
            setGraphError(message(e));
        }
    }
    const [file, setFile] = useState(files[0]),
        [view, setView] = useState('Editor'),
        [panel, setPanel] = useState(s.report ? 'Report' : 'Ticket');
    const [status, setStatus] = useState('Saved'),
        [error, setError] = useState(''),
        [running, setRunning] = useState('');
    const [rows, setRows] = useState<Result[]>(s.report?.results || []),
        [confirm, setConfirm] = useState(false);
    const [selection, setSelection] = useState('');
    const [seconds, setSeconds] = useState(s.deadline ? s.deadline - s.now : 0);
    const expired = !!s.deadline && seconds <= 0;
    const locked = !!s.report || expired || !!running || !!s.frozen;
    const url = '/' + s.id;
    const latest = useRef(s.draft),
        saved = useRef(s.draft),
        revision = useRef(s.revision);
    const saving = useRef<Promise<void>>();
    const delay = useRef<number>();
    const flush = useCallback(async () => {
        if (saving.current) await saving.current;
        if (saved.current === latest.current) return;
        if (saving.current) return saving.current;
        const next = latest.current;
        setStatus('Saving…');
        saving.current = api<{ revision: number }>(
            url,
            { revision: revision.current, draft: next },
            'PUT',
        )
            .then((r) => {
                revision.current = r.revision;
                saved.current = next;
                setStatus(latest.current === next ? 'Saved' : 'Unsaved');
            })
            .catch((e) => {
                setStatus('Save failed');
                setError(message(e));
                throw e;
            })
            .finally(() => {
                saving.current = undefined;
            });
        await saving.current;
    }, [url]);
    function edit(update: Partial<Draft>) {
        if (locked) return;
        latest.current = { ...latest.current, ...update };
        setDraft(latest.current);
        setStatus('Unsaved');
        setRows([]);
        clearTimeout(delay.current);
        delay.current = window.setTimeout(() => flush().catch(() => {}), 850);
    }
    useEffect(() => {
        function warn(e: BeforeUnloadEvent) {
            if (saved.current !== latest.current) {
                e.preventDefault();
                e.returnValue = true;
            }
        }
        window.addEventListener('beforeunload', warn);
        return () => {
            window.removeEventListener('beforeunload', warn);
            clearTimeout(delay.current);
        };
    }, []);
    useEffect(() => {
        if (!s.deadline || s.report) return;
        const end = Date.now() + (s.deadline - s.now) * 1000;
        const timer = setInterval(
            () => setSeconds(Math.max(0, Math.ceil((end - Date.now()) / 1000))),
            500,
        );
        return () => clearInterval(timer);
    }, [s]);
    async function run(final: boolean) {
        if (running) return;
        setConfirm(false);
        setError('');
        setRunning(final ? 'Grading…' : 'Testing…');
        clearTimeout(delay.current);
        try {
            if (!expired && !s.frozen) await flush();
            const body = { revision: revision.current };
            if (final) {
                const result = await api<Session>(url + '/submit', body);
                setS(result);
                setDraft(result.draft);
                latest.current = saved.current = result.draft;
                setStatus('Submitted');
                setRows(result.report!.results);
                setPanel('Report');
                setView('Diff');
            } else {
                const result = await api<{ results: Result[] }>(
                    url + '/run',
                    body,
                );
                setRows(result.results);
                setPanel('Results');
            }
        } catch (e) {
            setError(message(e));
        } finally {
            setRunning('');
        }
    }
    const [showChat, setShowChat] = useState(true);
    const next = Number(localStorage.getItem('arena.next.' + s.id));
    const language = c.language.toLowerCase();
    const content = file === 'checks.json' ? draft.tests : draft.files[file];
    const original = file === 'checks.json' ? '[]' : c.files[file];
    const editorLanguage = file === 'checks.json' ? 'json' : language;
    const options = {
        automaticLayout: true,
        fontSize: 14,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        padding: { top: 16 },
        wordWrap: 'on' as const,
        readOnly: locked,
    };
    const time = Math.max(0, seconds);
    return (
        <div className="ar-space">
            <dialog
                ref={graph}
                className="cx-dialog"
                aria-label="Repository graph"
                onClose={() => setMap(undefined)}
            >
                <Explorer
                    key={map ? 'ready' : 'loading'}
                    name={
                        c.title +
                        (s.deadline && !s.report
                            ? ' · ' + seconds + 's left'
                            : '')
                    }
                    data={map}
                    error={graphError}
                    close={() => graph.current?.close()}
                    open={(node) => {
                        if (!files.includes(node.file_path)) return;
                        jump.current = node.start_line;
                        setFile(node.file_path);
                        setSelection('');
                        setView('Editor');
                        graph.current?.close();
                    }}
                />
            </dialog>
            <div className="ar-bar">
                {latest.current === saved.current || expired ? (
                    <Link to="/arena">← Library</Link>
                ) : (
                    <button onClick={() => flush().catch(() => {})}>
                        Save
                    </button>
                )}
                <strong>
                    /{String(c.id).padStart(2, '0')} &nbsp; {c.title}
                </strong>
                <span className="ar-spacer" />
                {s.mode !== 'warmup' && (
                    <button disabled={!!running} onClick={explore}>
                        Graph
                    </button>
                )}
                <small>
                    {s.report ? 'Submitted' : status} · {modeLabel[s.mode]}
                </small>
                {s.deadline && !s.report && (
                    <b className="ar-timer">
                        {String(Math.floor(time / 60)).padStart(2, '0')}:
                        {String(time % 60).padStart(2, '0')}
                    </b>
                )}
                {!s.report && (
                    <>
                        <button disabled={locked} onClick={() => run(false)}>
                            ▷ Run tests
                        </button>
                        <button
                            className="ar-primary"
                            disabled={!!running}
                            onClick={() => setConfirm(true)}
                        >
                            {running || 'Submit →'}
                        </button>
                    </>
                )}
                {s.report && next > 0 && (
                    <button
                        disabled={busy}
                        className="ar-primary"
                        onClick={() => onNext(next)}
                    >
                        Start repair →
                    </button>
                )}
            </div>
            {error && (
                <div role="alert" className="ar-warn">
                    {error}{' '}
                    <button onClick={() => setError('')}>Dismiss</button>
                </div>
            )}
            {expired && !s.report && (
                <div className="ar-warn">
                    Time is up. Submit to grade the last server save. Unsaved
                    edits are excluded.
                </div>
            )}
            <div
                className={
                    'ar-grid' +
                    (showChat && !s.report && !expired ? '' : ' ar-wide')
                }
            >
                <aside className="ar-sidebar">
                    <h3>Repository</h3>
                    {files.concat('checks.json').map((f) => (
                        <button
                            key={f}
                            aria-pressed={f === file}
                            onClick={() => {
                                jump.current = undefined;
                                setFile(f);
                                setSelection('');
                                setView('Editor');
                            }}
                        >
                            {f === 'checks.json' ? '◇' : '⌘'} &nbsp;{f}
                            {f !== 'checks.json' &&
                            draft.files[f] !== c.files[f]
                                ? ' •'
                                : ''}
                        </button>
                    ))}
                    <h3>01 / Repair</h3>
                    <small>
                        {c.language} · {c.difficulty}
                    </small>
                    <p>{c.ticket}</p>
                    {c.hint && (
                        <details>
                            <summary>Reveal hint</summary>
                            <p>{c.hint}</p>
                        </details>
                    )}
                    {c.feature && (
                        <>
                            <h3>02 / Extend</h3>
                            <p>{c.feature}</p>
                            <small>
                                Implement extend(data, result) in the feature
                                module. data is the original input and result is
                                your repaired output.
                            </small>
                        </>
                    )}
                    <h3>Review</h3>
                    <p>{c.follow}</p>
                    <textarea
                        readOnly={locked}
                        value={draft.notes}
                        maxLength={5000}
                        placeholder="Explain your patch, trade-offs and how you verified it…"
                        onChange={(e) => edit({ notes: e.target.value })}
                    />
                </aside>
                <div className="ar-center">
                    <nav>
                        {[
                            'Editor',
                            'Diff',
                            ...(s.report ? ['Solution'] : []),
                        ].map((tab) => (
                            <button
                                key={tab}
                                aria-pressed={view === tab}
                                onClick={() => setView(tab)}
                            >
                                {tab}
                            </button>
                        ))}
                        <span className="ar-spacer" />
                        <small>{file}</small>
                        {!s.report && !expired && (
                            <button onClick={() => setShowChat((v) => !v)}>
                                ✦ Chat
                            </button>
                        )}
                    </nav>
                    <div className="ar-editor">
                        {view === 'Editor' && file === 'checks.json' ? (
                            <textarea
                                className="ar-json"
                                spellCheck={false}
                                aria-label="Personal tests JSON"
                                value={draft.tests}
                                readOnly={locked}
                                onChange={(e) =>
                                    edit({ tests: e.target.value })
                                }
                                maxLength={4096}
                            />
                        ) : view === 'Editor' ? (
                            <Editor
                                key={file + ':' + (jump.current || '')}
                                path={s.id + '/' + file}
                                language={editorLanguage}
                                theme="vs-dark"
                                value={content}
                                options={options}
                                onMount={(ed) => {
                                    if (jump.current) {
                                        ed.setPosition({
                                            lineNumber: jump.current,
                                            column: 1,
                                        });
                                        ed.revealLineInCenter(jump.current);
                                    }
                                    ed.onDidChangeCursorSelection((e) =>
                                        setSelection(
                                            ed
                                                .getModel()
                                                ?.getValueInRange(
                                                    e.selection,
                                                ) || '',
                                        ),
                                    );
                                }}
                                onChange={(v) => {
                                    if (v !== undefined && v !== content)
                                        edit({
                                            files: {
                                                ...draft.files,
                                                [file]: v,
                                            },
                                        });
                                }}
                            />
                        ) : (
                            <DiffEditor
                                key={file + view}
                                theme="vs-dark"
                                language={editorLanguage}
                                original={view === 'Diff' ? original : content}
                                modified={
                                    view === 'Diff'
                                        ? content
                                        : (s.report?.reference[file] ?? content)
                                }
                                options={{
                                    ...options,
                                    readOnly: true,
                                    renderSideBySide: false,
                                }}
                            />
                        )}
                    </div>
                    <nav>
                        {[
                            'Ticket',
                            'Results',
                            ...(s.report ? ['Report'] : []),
                        ].map((t) => (
                            <button
                                key={t}
                                aria-pressed={panel === t}
                                onClick={() => setPanel(t)}
                            >
                                {t}
                            </button>
                        ))}
                        <span className="ar-spacer" />
                        <small>
                            {running ||
                                (rows.length
                                    ? rows.filter((r) => r.passed).length +
                                      ' / ' +
                                      rows.length +
                                      ' passed'
                                    : '')}
                        </small>
                    </nav>
                    <div className="ar-console" aria-live="polite">
                        {panel === 'Ticket' ? (
                            <>
                                <p>
                                    Implement <code>run(input)</code> in the
                                    service and policy modules.{' '}
                                    {c.feature &&
                                        'Complete the feature module for another 25 points.'}{' '}
                                    Keep the JSON interface. Standard runtime
                                    only, no network. Add up to five{' '}
                                    <code>[input, expected]</code> pairs in
                                    checks.json. Your own new regression earns
                                    15 points when it fails on the starter and
                                    passes on your fix and the reference.
                                </p>
                                {c.examples.map(([input, expected], i) => (
                                    <pre key={i}>
                                        Input &nbsp; {JSON.stringify(input)}
                                        {'\n'}Output &nbsp;
                                        {JSON.stringify(expected)}
                                        {c.feature &&
                                            '\nFeature ' +
                                                JSON.stringify(
                                                    c.featureExamples[i],
                                                )}
                                    </pre>
                                ))}
                            </>
                        ) : panel === 'Results' ? (
                            rows.length ? (
                                <Checks rows={rows} />
                            ) : (
                                <p>
                                    Run tests to check the public examples and
                                    your cases.
                                </p>
                            )
                        ) : (
                            s.report && (
                                <>
                                    <h2>
                                        {s.report.score} / 100 ·{' '}
                                        {s.report.score === 100
                                            ? 'Mastered'
                                            : 'Patch review'}
                                    </h2>
                                    <p>{s.report.explanation}</p>
                                    <p>
                                        Official checks ·{' '}
                                        {s.report.score -
                                            (s.report.regression ? 15 : 0)}
                                        /85 &nbsp; Novel regression ·{' '}
                                        {s.report.regression ? 15 : 0}/15
                                    </p>
                                    <p>
                                        Review failed inputs in Results.
                                        Solution compares your selected module
                                        with the reference. Your follow-up is
                                        for reflection and does not affect the
                                        score.
                                    </p>
                                    <a
                                        href={s.report.source}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        Engineering reference →
                                    </a>
                                </>
                            )
                        )}
                    </div>
                </div>
                {!s.report && !expired && (
                    <div hidden={!showChat}>
                        <Chat
                            s={s}
                            file={file}
                            content={content}
                            selection={selection}
                        />
                    </div>
                )}
            </div>
            {confirm && (
                <div className="ar-shade">
                    <section
                        role="dialog"
                        aria-label="Confirm submission"
                        className="ar-dialog"
                    >
                        <h2>Submit your patch?</h2>
                        <p>
                            This locks the attempt and reveals the hidden checks
                            and reference solution. Runtime or syntax errors can
                            earn zero points.
                        </p>
                        <div className="ar-line">
                            <button onClick={() => setConfirm(false)}>
                                Cancel
                            </button>
                            <button
                                className="ar-primary"
                                onClick={() => run(true)}
                            >
                                Grade submission
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}
