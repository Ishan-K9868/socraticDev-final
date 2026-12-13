import { useEffect, useRef, useState } from 'react';
import type { NodeInfo, SearchSource, Hit } from './model';

import { request, type Status, type Results } from './useIndex';

export function Related({
    source,
    item,
    apply,
}: {
    source: SearchSource;
    item: NodeInfo;
    apply: (hits: Hit[]) => void;
}) {
    const [label, set] = useState('Find similar files');
    const [busy, wait] = useState(false);
    const active = useRef<AbortController>();
    useEffect(() => () => active.current?.abort(), []);
    async function find() {
        const c = new AbortController();
        active.current = c;
        wait(true);
        try {
            const data = await request<Results>(source, 'discover', c.signal, {
                path: item.file_path,
                limit: 5,
            });
            if (c.signal.aborted) return;
            if (data.results.length) apply(data.results);
            else
                set(
                    data.mode === 'semantic'
                        ? 'No close matches'
                        : 'Unavailable · Retry',
                );
        } catch {
            if (!c.signal.aborted) set('Unavailable · Retry');
        } finally {
            if (!c.signal.aborted) wait(false);
        }
    }
    return (
        <button className="cx-magic" disabled={busy} onClick={find}>
            <span aria-hidden="true">✧ </span>
            {busy ? 'Comparing…' : label}
        </button>
    );
}

function describe(s?: Status) {
    if (!s) return 'Checking local index…';
    switch (s.state) {
        case 'ready':
            return 'EmbeddingGemma · ' + s.total + ' chunks indexed locally';
        case 'empty':
            return 'No indexable source in this project.';
        case 'stale':
            return 'The model changed. Reimport to rebuild semantic matches.';
        case 'offline':
            return 'Keyword search available. Waiting for local EmbeddingGemma. Retrying automatically.';
        case 'error':
            return 'The search service could not be reached.';
        case 'missing':
            return 'Search is unavailable for this snapshot. Reopen the draft or import the project again.';
        default:
            return (
                'Indexing locally · ' +
                s.done +
                ' / ' +
                s.total +
                ' chunks. Keyword search is available.'
            );
    }
}
export function CodeSearch({
    source,
    status,
    retry,
    open,
    locate,
    chat,
    close,
}: {
    source: SearchSource;
    status?: Status;
    retry: () => void;
    open: (n: NodeInfo, ask?: boolean) => void;
    locate: (hit: Hit) => void;
    chat?: boolean;
    close: () => void;
}) {
    const [query, type] = useState('');
    const [keywordOnly, toggle] = useState(false);
    const [data, show] = useState<Results>();
    const [message, say] = useState('');
    const [busy, wait] = useState(false);
    const active = useRef<AbortController>();
    useEffect(() => () => active.current?.abort(), []);
    async function run() {
        if (!query.trim()) return;
        active.current?.abort();
        const c = new AbortController();
        active.current = c;
        wait(true);
        say('');
        show(undefined);
        try {
            const results = await request<Results>(
                source,
                'discover',
                c.signal,
                { query: query.trim(), keyword_only: keywordOnly },
            );
            if (!c.signal.aborted) show(results);
        } catch {
            if (!c.signal.aborted)
                say('Search failed. Try again or refresh your project.');
        } finally {
            if (!c.signal.aborted) wait(false);
        }
    }
    return (
        <section
            className="cx-discover"
            aria-label="Search code"
            onKeyDown={(e) => {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    close();
                }
            }}
        >
            <div className="cx-row">
                <h3>Search code</h3>
                <button onClick={close} aria-label="Close code search">
                    ×
                </button>
            </div>
            <div className="cx-index" role="status">
                <small>
                    {describe(status)}{' '}
                    {status?.skipped
                        ? status.skipped + ' files partly or fully skipped.'
                        : ''}
                </small>
                {(status?.state === 'offline' || status?.state === 'error') && (
                    <button onClick={retry}>Retry</button>
                )}
                {status?.state === 'indexing' && (
                    <progress max={status.total} value={status.done} />
                )}
            </div>
            {status &&
                !['missing', 'empty', 'error'].includes(status.state) && (
                    <>
                        <form
                            className="cx-row"
                            onSubmit={(e) => {
                                e.preventDefault();
                                void run();
                            }}
                        >
                            <input
                                autoFocus
                                maxLength={500}
                                aria-label="Search project code"
                                placeholder="Where are uploads validated?"
                                value={query}
                                onChange={(e) => {
                                    active.current?.abort();
                                    wait(false);
                                    type(e.target.value);
                                    show(undefined);
                                    say('');
                                }}
                            />
                            <button
                                aria-label="Run code search"
                                disabled={busy || !query.trim()}
                            >
                                Go
                            </button>
                        </form>
                        <label className="cx-keyword">
                            <input
                                type="checkbox"
                                checked={keywordOnly}
                                onChange={(e) => {
                                    active.current?.abort();
                                    toggle(e.target.checked);
                                    show(undefined);
                                    wait(false);
                                    say('');
                                }}
                            />{' '}
                            Keyword only
                        </label>
                        <small role="status">
                            {busy
                                ? 'Searching project…'
                                : message ||
                                  (data
                                      ? data.mode === 'hybrid'
                                          ? 'Keyword + semantic matches'
                                          : data.mode === 'partial'
                                            ? 'Keyword + partial semantic matches'
                                            : data.mode === 'expired'
                                              ? 'Snapshot expired'
                                              : 'Keyword matches only'
                                      : 'Describe a behavior or enter an identifier.')}
                        </small>
                        {data && !data.results.length && (
                            <p>No matches. Try a shorter query.</p>
                        )}
                        {data?.results.map((hit) => {
                            const node = {
                                ...hit,
                                type: 'FILE',
                                label: hit.file_path.split('/').pop()!,
                                id: hit.file_path,
                            };
                            return (
                                <article key={hit.file_path}>
                                    <button
                                        className="cx-entry"
                                        onClick={() => locate(hit)}
                                    >
                                        <span>
                                            {node.label}
                                            <small>
                                                {hit.file_path} · L
                                                {hit.start_line}–{hit.end_line}
                                            </small>
                                        </span>
                                        <small>Show on map</small>
                                    </button>
                                    <div className="cx-row">
                                        <small>
                                            {hit.keyword
                                                ? 'Keyword '
                                                : 'Semantic '}
                                            {hit.cosine !== null
                                                ? ' · ' +
                                                  hit.cosine.toFixed(2) +
                                                  ' cosine'
                                                : ''}
                                        </small>
                                        <button onClick={() => open(node)}>
                                            Open file
                                        </button>
                                        {chat && (
                                            <button
                                                onClick={() => open(node, true)}
                                            >
                                                Attach
                                            </button>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </>
                )}
        </section>
    );
}
