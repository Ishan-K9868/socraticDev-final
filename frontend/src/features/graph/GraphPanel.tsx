import { useProjectSource } from '../upload/useProjectSource';
import { useState, useMemo, useEffect } from 'react';
import { graphragAPI } from '../../services';
import { useStore } from '../../store/useStore';
import type { ProjectFile } from '../../utils/projectAnalyzer';
import DependencyGraph from './DependencyGraph';
import { tint, Data, NodeInfo, Mode, Scene, Options, PAGE } from './model';
import { CodeSearch, Related } from './CodeSearch';
import { useIndex } from './useIndex';
import type { SearchSource } from './model';
import './explorer.css';

const initial: Options = {
    mode: 'Files',
    external: false,
    isolated: true,
    depth: 1,
    direction: 'Both',
    focus: '',
    to: '',
    grid: false,
    page: 0,
};
const modes: Mode[] = [
    'Folders',
    'Clusters',
    'Files',
    'Symbols',
    'Calls',
    'Cycles',
];
function flatten(files: ProjectFile[]): ProjectFile[] {
    return files.flatMap((f) =>
        f.type === 'file' ? [f] : flatten(f.children || []),
    );
}
export default function GraphPanel({
    navigate,
}: {
    navigate: (tab: 'chat' | 'upload', line?: number) => void;
}) {
    const {
        projectContext: project,
        projectFiles,

        addChatContextSnippet,
    } = useStore();
    const { notice, openSource } = useProjectSource();
    const files = useMemo(() => flatten(projectFiles), [projectFiles]);
    const [symbol, setSymbol] = useState(false),
        [refresh, reload] = useState(0);
    const [data, load] = useState<Data>(),
        [error, fail] = useState('');
    const id = project?.id;
    useEffect(() => {
        if (!id) return;
        let active = true;
        load(undefined);
        fail('');
        graphragAPI
            .getGraphVisualization({
                project_id: id,
                view_mode: symbol ? 'symbol' : 'file',
                include_external: true,
                include_isolated: true,
                max_nodes: 20000,
                max_edges: 60000,
            })
            .then((result) => {
                if (active) load(result);
            })
            .catch(() => {
                if (active)
                    fail(
                        'The project graph could not be loaded. Check the indexing service and try again.',
                    );
            });
        return () => {
            active = false;
        };
    }, [id, symbol, refresh]);
    function local(n: NodeInfo) {
        const path = n.file_path?.split('\\').join('/');
        return (
            files.find((f) => f.path === path) ||
            files.find((f) => f.path === project?.name + '/' + path)
        );
    }
    async function open(n: NodeInfo, ask = false) {
        const f = local(n);
        if (!f) return;
        const source = await openSource(f);
        if (!source) return;
        const { doc, content } = source;
        if (doc && ask) {
            const start = n.start_line || 1;
            const lines = content
                .split('\n')
                .slice(
                    start - 1,
                    Math.min(n.end_line || start + 59, start + 59),
                );
            addChatContextSnippet({
                documentId: doc,
                documentName: f.name,
                languageMode: f.language || 'text',
                text: lines.join('\n').slice(0, 6000),
                startLine: start,
                endLine: start + lines.length - 1,
            });
        }
        navigate('chat', n.start_line);
    }
    if (!project)
        return (
            <div className="cx cx-empty">
                <h2>Explore a codebase</h2>
                <p>
                    Upload a folder, ZIP or GitHub repository to trace imports
                    and calls.
                </p>
                <button onClick={() => navigate('upload')}>
                    Upload project →
                </button>
            </div>
        );
    return (
        <Explorer
            key={id}
            source={
                id
                    ? {
                          project: id,
                          token: sessionStorage.getItem('preview:' + id) || '',
                      }
                    : undefined
            }
            notice={notice}
            name={project.name}
            data={data}
            error={error}
            requestSymbols={setSymbol}
            refresh={() => reload((v) => v + 1)}
            open={open}
            available={(n) => !!local(n)}
            chat
        />
    );
}

type Props = {
    source?: SearchSource;
    notice?: string;
    name: string;
    data?: Data;
    error?: string;
    requestSymbols?: (symbol: boolean) => void;
    refresh?: () => void;
    close?: () => void;
    open: (node: NodeInfo, chat?: boolean) => void;
    available?: (node: NodeInfo) => boolean;
    chat?: boolean;
};
export function Explorer({
    source,
    notice,
    name,
    data,
    error,
    requestSymbols,
    refresh,
    close,
    open,
    available,
    chat,
}: Props) {
    const discovery = source || data?.search;
    const { status, retry } = useIndex(discovery?.project, discovery?.token);
    const [discover, expand] = useState(false);
    const [opt, set] = useState(initial),
        [selected, select] = useState(''),
        [query, search] = useState('');
    const [result, show] = useState<{ scene?: Scene; error?: string }>({}),
        [busy, working] = useState(false);
    const [auto, manual] = useState(true);
    const [target, setTarget] = useState(false);
    const [history, save] = useState<Options[]>([]);
    const [compact, resize] = useState(window.innerWidth < 760);
    useEffect(() => {
        const media = window.matchMedia('(max-width:760px)');
        function update() {
            resize(media.matches);
        }
        media.addEventListener('change', update);
        return () => media.removeEventListener('change', update);
    }, []);
    const mode =
        auto && data && data.nodes.filter((n) => n.type === 'FILE').length > 24
            ? 'Folders'
            : opt.mode;
    const scene = result.scene;
    useEffect(() => {
        show({});
        if (!data) return;
        working(true);
        const worker = new Worker(
            new URL('./layout.worker.ts', import.meta.url),
            { type: 'module' },
        );
        worker.onmessage = (event) => {
            show(event.data);
            working(false);
        };
        worker.onerror = () => {
            show({ error: 'Layout unavailable. Reload the graph.' });
            working(false);
        };
        worker.postMessage({
            source: data,
            options: { ...opt, mode, compact },
        });
        return () => worker.terminate();
    }, [data, opt, mode, compact]);
    const raw = useMemo(
        () => new Map(data?.nodes.map((n) => [n.id, n])),
        [data],
    );
    const scope = useMemo(
        () => new Map(scene?.scope.nodes.map((n) => [n.id, n])),
        [scene],
    );
    const item = scope.get(selected);
    const issues = useMemo(
        () =>
            data?.nodes.filter((n) => n.parse_error || n.unresolved?.length) ||
            [],
        [data],
    );
    function go(change: Partial<Options>, remember = true) {
        if (remember) save((h) => [...h.slice(-15), { ...opt, mode }]);
        manual(false);
        expand(false);
        const next = { ...opt, mode, page: 0, ...change };
        if (
            change.similar === undefined &&
            (change.focus !== undefined ||
                change.mode ||
                change.to ||
                change.direction ||
                change.isolated !== undefined)
        )
            next.similar = undefined;
        if (change.mode && !change.group) next.group = undefined;
        set(next);
        requestSymbols?.(next.mode === 'Symbols' || next.mode === 'Calls');
        select(next.focus);
        search('');
        setTarget(false);
    }
    function focus(id: string) {
        if (target) {
            go({ to: id });
            return;
        }
        go({ focus: id, to: '', depth: 1, direction: 'Both' });
    }
    function choose(id: string) {
        if (target) {
            focus(id);
            return;
        }
        select(id === selected ? '' : id);
    }
    function entry(n: NodeInfo, run: () => void, extra?: string) {
        return (
            <button className="cx-entry" key={n.id + extra} onClick={run}>
                <i style={{ background: tint(n) }} />
                <span>
                    {n.label}
                    <small>
                        {n.file_path}
                        {n.start_line ? ' · L' + n.start_line : ''}
                    </small>
                </span>
                {extra && <small>{extra}</small>}
            </button>
        );
    }
    const matches = useMemo(
        () =>
            scene?.scope.nodes
                .filter((n) =>
                    (n.label + ' ' + n.file_path)
                        .toLowerCase()
                        .includes(query.trim().toLowerCase()),
                )
                .slice(0, 40) || [],
        [scene, query],
    );
    const issue = error || result.error;
    const group = mode === 'Folders' || mode === 'Clusters';
    const connections = (incoming: boolean) => {
        const links = scene!.scope.edges.filter((e) =>
            incoming ? e.target === selected : e.source === selected,
        );
        return (
            <div>
                <h4>
                    {incoming ? 'Incoming' : 'Outgoing'} · {links.length}
                </h4>
                {links.slice(0, 100).map((e) => {
                    const n = scope.get(incoming ? e.source : e.target);
                    return (
                        n &&
                        entry(
                            n,
                            () => focus(n.id),
                            e.type.toLowerCase() +
                                (e.count
                                    ? ' ×' + e.count
                                    : e.line
                                      ? ' L' + e.line
                                      : ''),
                        )
                    );
                })}
                {links.length > 100 && <small>Showing first 100</small>}
            </div>
        );
    };
    return (
        <div className="cx">
            <header>
                <div>
                    <h2>Codebase Explorer</h2>
                    <small>
                        {name}{' '}
                        {data &&
                            ' · ' +
                                data.nodes.filter((n) => n.type === 'FILE')
                                    .length +
                                ' files'}
                    </small>
                </div>
                <div className="cx-search">
                    <input
                        aria-label="Search graph"
                        placeholder={
                            target
                                ? 'Choose destination…'
                                : 'Find in ' + mode.toLowerCase() + '…'
                        }
                        value={query}
                        onFocus={() => expand(false)}
                        onChange={(e) => search(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && matches[0])
                                focus(matches[0].id);
                            if (e.key === 'Escape') {
                                search('');
                                setTarget(false);
                            }
                        }}
                    />
                    {(query || target) && (
                        <div className="cx-results">
                            <button
                                onClick={() => {
                                    setTarget(false);
                                    search('');
                                }}
                            >
                                Cancel
                            </button>
                            {matches.length ? (
                                matches.map((n) => entry(n, () => focus(n.id)))
                            ) : (
                                <p>No matches here</p>
                            )}
                        </div>
                    )}
                </div>
                {discovery && (
                    <button
                        className="cx-magic"
                        aria-label="Search code"
                        aria-expanded={discover}
                        onClick={() => {
                            expand(!discover);
                            search('');
                            setTarget(false);
                        }}
                    >
                        <i data-state={status?.state} />
                        Search code
                    </button>
                )}
                {refresh && <button onClick={refresh}>Refresh</button>}
                {close && <button onClick={close}>Close ×</button>}
            </header>
            <nav>
                {modes.map((m) => (
                    <button
                        key={m}
                        aria-pressed={mode === m}
                        onClick={() =>
                            go({
                                ...initial,
                                group: undefined,
                                mode: m,
                                external: opt.external,
                            })
                        }
                    >
                        {m}
                    </button>
                ))}
            </nav>
            <div className="cx-options">
                {history.length > 0 && (
                    <button
                        onClick={() => {
                            go(history[history.length - 1], false);
                            save(history.slice(0, -1));
                        }}
                    >
                        ← Back
                    </button>
                )}
                {(opt.focus || opt.group) && (
                    <button
                        onClick={() =>
                            go({ focus: '', to: '', group: undefined })
                        }
                    >
                        All {mode.toLowerCase()}
                    </button>
                )}
                {mode === 'Folders' && !opt.focus && (
                    <select
                        aria-label="Folder depth"
                        value={opt.folderDepth || 0}
                        onChange={(e) => go({ folderDepth: +e.target.value })}
                    >
                        <option value={0}>Auto depth</option>
                        {[1, 2, 3, 4, 5].map((level) => (
                            <option key={level} value={level}>
                                Level {level}
                            </option>
                        ))}
                        <option value={1000}>Every folder</option>
                    </select>
                )}
                {opt.focus && !opt.to ? (
                    <>
                        <select
                            aria-label="Direction"
                            value={opt.direction}
                            onChange={(e) =>
                                go({
                                    direction: e.target
                                        .value as Options['direction'],
                                })
                            }
                        >
                            {['Both', 'Impact', 'Dependencies'].map((d) => (
                                <option key={d}>{d}</option>
                            ))}
                        </select>
                        <select
                            aria-label="Depth"
                            value={opt.depth}
                            onChange={(e) => go({ depth: +e.target.value })}
                        >
                            {[1, 2, 3, 5, 10].map((i) => (
                                <option value={i} key={i}>
                                    {i} hop{i > 1 ? 's' : ''}
                                </option>
                            ))}
                        </select>
                        <button onClick={() => setTarget(!target)}>
                            Trace path →
                        </button>
                    </>
                ) : (
                    <>
                        {mode !== 'Calls' && mode !== 'Cycles' && (
                            <>
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={opt.external}
                                        onChange={() =>
                                            go({
                                                external: !opt.external,
                                                focus: '',
                                                to: '',
                                            })
                                        }
                                    />{' '}
                                    Packages
                                </label>
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={opt.isolated}
                                        onChange={() =>
                                            go({
                                                isolated: !opt.isolated,
                                                focus: '',
                                                to: '',
                                            })
                                        }
                                    />{' '}
                                    Isolated
                                </label>
                            </>
                        )}
                    </>
                )}
                <button onClick={() => go({ grid: !opt.grid }, false)}>
                    {opt.grid ? 'Auto layout' : 'Grid'}
                </button>
                {scene && (
                    <small>
                        {mode === 'Clusters' ? 'Inferred groups · ' : ''}
                        {scene.total} nodes · {scene.cycleCount} cyclic groups
                    </small>
                )}
            </div>
            {data?.stats?.truncated && (
                <div className="cx-alert">
                    Partial graph. Paths, cycles and impact cover loaded
                    relationships only.
                </div>
            )}
            {!!issues.length && (
                <details className="cx-alert">
                    <summary>
                        {issues.length} files with parse or resolution warnings
                    </summary>
                    {issues.map((n) => (
                        <div key={n.id}>
                            {n.file_path} ·{' '}
                            {n.parse_error ? 'Partial parse ' : ''}
                            {n.unresolved?.join(', ')}
                        </div>
                    ))}
                </details>
            )}
            {notice && (
                <div role="status" className="cx-alert">
                    {notice}
                </div>
            )}
            <main>
                {discover && discovery && (
                    <CodeSearch
                        source={discovery}
                        status={status}
                        retry={retry}
                        chat={chat}
                        open={open}
                        close={() => expand(false)}
                        locate={(hit) => {
                            const n = data?.nodes.find(
                                (n) =>
                                    n.type === 'FILE' &&
                                    n.file_path === hit.file_path,
                            );
                            if (n)
                                go({ ...initial, mode: 'Files', focus: n.id });
                            else
                                open({
                                    ...hit,
                                    id: hit.file_path,
                                    type: 'FILE',
                                    label: hit.file_path,
                                });
                        }}
                    />
                )}
                {issue ? (
                    <div className="cx-empty">{issue}</div>
                ) : !data || busy || !scene ? (
                    <div className="cx-empty">Building map…</div>
                ) : !scene.nodes.length ? (
                    <div className="cx-empty">
                        {opt.to
                            ? 'No directed path in this view.'
                            : mode === 'Cycles'
                              ? 'No import cycles detected.'
                              : mode === 'Calls'
                                ? 'No statically resolved calls.'
                                : group
                                  ? 'No groups here. Try Files.'
                                  : 'No matches. Check filters or re-index the project.'}
                    </div>
                ) : (
                    <>
                        <DependencyGraph
                            scene={scene}
                            selected={selected}
                            choose={choose}
                        />
                        {item && !discover && (
                            <aside>
                                <button
                                    className="cx-close"
                                    aria-label="Close details"
                                    onClick={() => select('')}
                                >
                                    ×
                                </button>
                                <small style={{ color: tint(item) }}>
                                    {item.type.replace('_', ' ')}
                                </small>
                                <h3>{item.label}</h3>
                                <small>
                                    {item.file_path}
                                    {item.start_line
                                        ? ' · L' + item.start_line
                                        : ''}
                                </small>
                                <div className="cx-actions">
                                    {item.members ? (
                                        <button
                                            onClick={() =>
                                                go({
                                                    ...initial,
                                                    mode: 'Files',
                                                    group: item.members,
                                                    external: opt.external,
                                                })
                                            }
                                        >
                                            Explore {item.members.length} files
                                            →
                                        </button>
                                    ) : item.file_path &&
                                      (!available || available(item)) ? (
                                        <>
                                            <button onClick={() => open(item)}>
                                                Open file ↗
                                            </button>
                                            {chat && (
                                                <button
                                                    onClick={() =>
                                                        open(item, true)
                                                    }
                                                >
                                                    Attach to chat
                                                </button>
                                            )}
                                        </>
                                    ) : item.file_path ? (
                                        <small>
                                            Source preview unavailable
                                        </small>
                                    ) : null}
                                    {discovery &&
                                        item.type === 'FILE' &&
                                        status?.state === 'ready' && (
                                            <Related
                                                key={item.id}
                                                source={discovery}
                                                item={item}
                                                apply={(similar) =>
                                                    go({
                                                        ...initial,
                                                        focus: item.id,
                                                        similar,
                                                    })
                                                }
                                            />
                                        )}
                                    {opt.focus !== selected && (
                                        <button onClick={() => focus(selected)}>
                                            Focus here
                                        </button>
                                    )}
                                </div>
                                {opt.similar && opt.focus === selected && (
                                    <section className="cx-near">
                                        <h4>Similar code</h4>
                                        <small>
                                            Cosine similarity · dotted lines
                                            suggest related code. Arrows show
                                            imports.
                                        </small>
                                        {opt.similar.map((hit) => {
                                            const n = scene.scope.nodes.find(
                                                (n) =>
                                                    n.file_path ===
                                                    hit.file_path,
                                            );
                                            return (
                                                n &&
                                                entry(
                                                    n,
                                                    () => focus(n.id),
                                                    hit.cosine?.toFixed(2),
                                                )
                                            );
                                        })}
                                        <button
                                            onClick={() =>
                                                go({ focus: selected })
                                            }
                                        >
                                            Hide similarity
                                        </button>
                                    </section>
                                )}
                                {item.members && (
                                    <details>
                                        <summary>Members</summary>
                                        {item.members.slice(0, 100).map((id) =>
                                            entry(raw.get(id)!, () =>
                                                go({
                                                    ...initial,
                                                    focus: id,
                                                    external: opt.external,
                                                }),
                                            ),
                                        )}
                                    </details>
                                )}
                                {opt.focus === selected && !opt.to && (
                                    <details>
                                        <summary>
                                            Potential impact ·{' '}
                                            {scene.impact.length}
                                        </summary>
                                        {scene.impact
                                            .slice(0, 100)
                                            .map(
                                                ([id, depth]) =>
                                                    scope.has(id) &&
                                                    entry(
                                                        scope.get(id)!,
                                                        () => focus(id),
                                                        depth + ' hops',
                                                    ),
                                            )}
                                        {scene.impact.length > 100 && (
                                            <small>Showing first 100</small>
                                        )}
                                    </details>
                                )}
                                {connections(false)}
                                {connections(true)}
                            </aside>
                        )}
                    </>
                )}
            </main>
            {scene && (
                <footer>
                    <span>
                        {scene.path.length
                            ? scene.path.length - 1 + ' hops · shortest path'
                            : scene.nodes.length +
                              ' shown · ' +
                              scene.edges.length +
                              '/' +
                              scene.links +
                              ' links on page'}
                    </span>
                    {scene.total > PAGE && (
                        <>
                            <button
                                disabled={!opt.page}
                                onClick={() =>
                                    go({ page: opt.page - 1 }, false)
                                }
                            >
                                Prev
                            </button>
                            {opt.page + 1}/{Math.ceil(scene.total / PAGE)}
                            <button
                                disabled={(opt.page + 1) * PAGE >= scene.total}
                                onClick={() =>
                                    go({ page: opt.page + 1 }, false)
                                }
                            >
                                Next
                            </button>
                        </>
                    )}
                    <span className="cx-key">
                        {opt.similar && (
                            <span className="cx-purple">··· Similar · </span>
                        )}
                        <b>→ Outgoing</b> · <em>← Incoming</em> · Drag to pan
                    </span>
                </footer>
            )}
        </div>
    );
}
