import { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import dagre from '@dagrejs/dagre';
import type { Heap, ExecutionTrace } from './types';

function network(heap: Heap) {
    const graph = new dagre.graphlib.Graph({ multigraph: true })
        .setGraph({ rankdir: 'TB', nodesep: 22, ranksep: 60, marginx: 20, marginy: 24 });
    for (const o of heap.objects) graph.setNode(o.id, { width: 138, height: 68 });
    for (const o of heap.objects) {
        for (const [name, , target] of o.entries) {
            if (target && graph.hasNode(target)) graph.setEdge(o.id, target, { label: name }, name);
        }
    }
    dagre.layout(graph);
    return graph;
}

function ObjectGraph({ heap, prev }: { heap: Heap; prev?: Heap }) {
    const g = useMemo(() => network(heap), [heap]);
    const { width, height } = g.graph();
    const reduced = useReducedMotion();
    return <div className="vz-net">
        <svg role="img" aria-label="Object references" viewBox={`0 0 ${width} ${height}`}
            style={{ minWidth: Math.min(width || 0, 1500), maxHeight: Math.max(240, height || 0) }}>
            <defs><marker id="vz-end" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                <path d="M0 0 L7 3 L0 6Z" fill="var(--green)" />
            </marker></defs>
            {g.edges().map(e => {
                const points = g.edge(e).points;
                const label = points[Math.floor(points.length / 2)];
                return <g key={JSON.stringify(e)}>
                    <polyline points={points.map(p => p.x + ',' + p.y).join(' ')} fill="none" stroke="var(--green)" strokeWidth="1.7" markerEnd="url(#vz-end)" />
                    <text x={label.x + 7} y={label.y - 4} fontSize={12} fill="var(--green)">{e.name?.slice(0, 12)}</text>
                </g>;
            })}
            {heap.objects.map(o => {
                const { x, y } = g.node(o.id);
                const names = Object.keys(heap.roots).filter(n => heap.roots[n] === o.id);
                const old = prev?.objects.find(item => item.id === o.id);
                const changed = JSON.stringify(old?.entries) !== JSON.stringify(o.entries);
                const name = names.join(', ') || o.kind;
                const value = o.entries.find(([key]) => ['value', 'val', 'data', 'key'].includes(key))?.[1]
                    ?? o.entries.find(([, , ref]) => !ref)?.[1] ?? o.kind;
                return <motion.g key={o.id} initial={false} animate={{ x, y }} transition={{ duration: reduced ? 0 : 0.28 }}>
                    <title>{name} · @{o.id}</title>
                    <rect x={-69} y={-34} rx={12} width={138} height={68} fill="var(--surface)" stroke={changed ? 'var(--accent)' : 'var(--stroke)'} strokeWidth={2} />
                    <text textAnchor="middle" fontSize={12} y={-10} fill="var(--muted)">@{o.id} · {name.slice(0, 13)}</text>
                    <text textAnchor="middle" fontSize={18} fontWeight={700} y={16} fill="var(--ink)">{value.slice(0, 10)}</text>
                </motion.g>;
            })}
        </svg>
    </div>;
}

export function MemoryView({ trace, index, jump }: { trace: ExecutionTrace; index: number; jump: (i: number) => void }) {
    const reduced = useReducedMotion();
    const heap = trace.steps[index].heap;
    const prev = trace.steps[index - 1]?.heap;
    const visits = useMemo(() => trace.steps.flatMap((s, i) => s.heap?.objects.length ? [i] : []), [trace]);
    const previous = [...visits].reverse().find(i => i < index);
    const next = visits.find(i => i > index);
    return <div className="vz-memory">
        <div className="vz-bar">
            <strong>Memory · Line {trace.steps[index].line}</strong><span className="vz-push" />
            <button disabled={previous === undefined} onClick={() => jump(previous!)}>← Prev</button>
            <button disabled={next === undefined} onClick={() => jump(next!)}>Next →</button>
        </div>
        {!heap?.objects.length ? <div className="vz-empty">
            <h2>{visits.length ? 'No objects in this frame' : 'No objects in this trace'}</h2>
            <p>{visits.length ? 'Use the arrows to visit a frame containing data.' : 'Load Insertion sort to see an array change as you step.'}</p>
            {visits.length > 0 && <button className="vz-primary" onClick={() => jump(next ?? previous!)}>Show data</button>}
        </div> : <>
            {heap.objects.some(o => o.kind === 'object' || o.entries.some(item => item[2])) && <ObjectGraph heap={heap} prev={prev} />}
            {heap.objects.map(o => {
                const names = Object.keys(heap.roots).filter(n => heap.roots[n] === o.id);
                const old = prev?.objects.find(item => item.id === o.id);
                const array = o.kind === 'array';
                const map = o.kind === 'map';
                const scale = map && o.entries.every(([, v]) => /^\d{1,12}$/.test(v))
                    ? Math.max(1, ...o.entries.map(([, v]) => Number(v))) : 0;
                return <section className="vz-object" key={o.id}>
                    <div><b>@{o.id}</b> {names.join(' = ') || o.kind} {names.length > 1 && <small>Shared reference</small>}</div>
                    {map && <div className="vz-map-head"><span>Key</span><span>Value</span></div>}
                    <div className={array ? 'vz-cells' : scale ? 'vz-fields vz-bars' : 'vz-fields'}>
                        {o.entries.map(([key, value, ref], i) => {
                            const last = old?.entries.find(item => item[0] === key)?.[1];
                            const label = array ? value : key;
                            const occurrence = o.entries.slice(0, i).filter(e => e[array ? 1 : 0] === label).length;
                            return <motion.div key={label + '/' + occurrence} layout={reduced ? false : 'position'}
                                transition={{ duration: .25 }} className={value !== last ? 'vz-delta' : ''}>
                                <small>{key}</small>
                                <code>{!array && last !== undefined && last !== value && <del>{last} → </del>}{ref ? '→ ' : ''}{value}</code>
                                {scale > 0 && <span className="vz-track" aria-hidden="true">
                                    <motion.span initial={false} animate={{ width: (100 * Number(value) / scale) + '%' }}
                                        transition={{ duration: reduced ? 0 : .24 }} />
                                </span>}
                            </motion.div>;
                        })}
                        {!o.entries.length && <small>Empty</small>}
                        {o.partial && <small>… partial preview</small>}
                    </div>
                </section>;
            })}
            <p>Matching @ numbers refer to the same object. Orange marks a new or changed value.</p>
        </>}
    </div>;
}
