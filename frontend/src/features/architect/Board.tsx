import { useEffect, useMemo, useRef, useState } from 'react';
import ReactFlow, {
    Background,
    Handle,
    MarkerType,
    Position,
    useNodesState,
    type ReactFlowInstance,
    type NodeProps,
} from 'reactflow';
import 'reactflow/dist/style.css';
import {
    blocks,
    connectionIssue,
    isEnd,
    kinds,
    name,
    nodesOf,
    type Design,
    type Frame,
    type Kind,
    type Meter,
} from './model';
import { Icon, Part } from './Art';
import { tint } from './palette';

interface Cell {
    k: Kind;
    units: number;
    meter?: Meter;
    active: boolean;
    from: Position;
    to: Position;
}
function Pool({ data: { k, units, meter: m, active, from, to } }: NodeProps<Cell>) {
    const problem = m && (m.lost || m.offline);
    const color = problem
        ? 'var(--warn)'
        : m && k === 'worker' && m.load > 1
          ? 'var(--gold)'
          : m
            ? 'var(--ok)'
            : tint(k);
    return (
        <div
            className={'ac-pool' + (active ? ' chosen' : '')}
            style={{ borderColor: active || m ? color : undefined }}
        >
            {k !== 'client' && <Handle type="target" position={to} />}
            <div>
                <Part kind={k} size={38} />
                <b>
                    {name(k)}
                    {units > 1 ? ' ×' + units : ''}
                </b>
            </div>
            <small style={{ color: m ? color : undefined }}>
                {m
                    ? m.offline
                        ? 'Offline'
                        : m.lost
                          ? m.lost + ' dropped'
                          : m.saved
                            ? m.saved + (k === 'gate' ? ' filtered' : ' served')
                            : k === 'worker'
                              ? Math.min(m.capacity, m.input) + ' processed'
                              : m.capacity
                                ? m.input + ' / ' + m.capacity + (k === 'queue' ? ' jobs' : ' rps')
                                : m.input + ' rps'
                    : k === 'client'
                      ? 'Traffic source'
                      : k === 'shard'
                        ? units + ' partitions'
                        : k === 'db' && units === 2
                          ? 'Primary + standby'
                          : k === 'db'
                            ? '140 rps / partition'
                            : blocks[k][2]
                              ? blocks[k][2] * units + (k === 'queue' ? ' jobs' : ' rps')
                              : 'Ready'}
            </small>
            <div className="ac-load">
                <i
                    style={{
                        background: color,
                        width: m ? Math.min(1, m.load || (m.input ? m.saved / m.input : 0)) * 100 + '%' : '0',
                    }}
                />
            </div>
            {!isEnd(k) && <Handle type="source" position={from} />}
        </div>
    );
}
const nodeTypes = { pool: Pool };
const options = { padding: 0.15, maxZoom: 1.35 };
interface Props {
    design: Design;
    frame?: Frame;
    playing: boolean;
    selected?: Kind;
    locked: boolean;
    choose: (k?: Kind) => void;
    edit: (d: Design) => void;
    notify: (message: string) => void;
    add: (k: Kind, at?: { x: number; y: number }) => void;
}
export function Board({ design: d, frame, playing, selected, locked, choose, edit, add, notify }: Props) {
    const container = useRef<HTMLDivElement>(null);
    const [instance, init] = useState<ReactFlowInstance>();
    const [narrow, resize] = useState(false);
    const [nodes, setNodes, onNodesChange] = useNodesState<Cell>([]);
    const layout = useMemo(() => {
        const order = nodesOf(d);
        const columns = narrow ? 2 : order.length > 6 ? 4 : 3;
        const grid = order.map((_, i) => {
            const row = Math.floor(i / columns);
            const column = row % 2 ? columns - 1 - (i % columns) : i % columns;
            return { x: column * 206, y: row * 128 };
        });
        const placed = order.map((k, i) => d.positions[k] || grid[i]);
        // A newly inserted block or a narrower grid can collide with a manual position.
        // Reflow the route together so both connection handles remain reachable.
        const overlaps = placed.some((a, i) =>
            placed.slice(i + 1).some((b) => Math.abs(a.x - b.x) < 186 && Math.abs(a.y - b.y) < 110)
        );
        return order.map((k, i) => {
            const row = Math.floor(i / columns);
            const reverse = row % 2 === 1;
            const index = i % columns;
            const position = overlaps ? grid[i] : placed[i];
            return {
                id: k,
                type: 'pool',
                position,
                ariaLabel: name(k),
                data: {
                    k,
                    units: d.pools[k]!,
                    active: selected === k,
                    meter: frame?.meters[k],
                    from: index === columns - 1 ? Position.Bottom : reverse ? Position.Left : Position.Right,
                    to: i && !index ? Position.Top : reverse ? Position.Right : Position.Left,
                },
            };
        });
    }, [d, selected, frame, narrow]);
    useEffect(() => setNodes(layout), [layout, setNodes]);
    const compact = !Object.keys(d.positions).length;
    useEffect(() => {
        if (!instance) return;
        let id: number;
        const observer = new ResizeObserver(([entry]) => {
            resize(entry.contentRect.width < 510);
            cancelAnimationFrame(id);
            id = requestAnimationFrame(() => instance.fitView(options));
        });
        observer.observe(container.current!);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(id);
        };
    }, [instance, nodes.length, compact, narrow]);
    const edges = d.links.map(([a, b]) => {
        const stroke = frame ? (frame.meters[a]?.lost ? 'var(--warn)' : 'var(--ok)') : 'var(--line)';
        return {
            id: a + '-' + b,
            source: a,
            target: b,
            type: 'smoothstep',
            animated: playing,
            style: { stroke, strokeWidth: 2, strokeDasharray: frame ? '6 4' : undefined },
            markerEnd: { type: MarkerType.ArrowClosed, color: stroke, width: 17, height: 17 },
        };
    });
    return (
        <div
            className="ac-board"
            ref={container}
            style={narrow ? { height: Math.max(320, Math.ceil(nodes.length / 2) * 122) } : undefined}
            onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
            }}
            onDrop={(e) => {
                e.preventDefault();
                const k = e.dataTransfer.getData('application/architect') as Kind;
                if (!instance || locked || !kinds.includes(k)) return;
                const pos = instance.screenToFlowPosition({ x: e.clientX, y: e.clientY });
                add(k, { x: pos.x - 78, y: pos.y - 40 });
            }}
        >
            <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                nodeTypes={nodeTypes}
                onInit={init}
                minZoom={0.18}
                maxZoom={2.2}
                deleteKeyCode={null}
                zoomOnScroll={false}
                nodesDraggable={!locked}
                nodesConnectable={!locked}
                onPaneClick={() => choose()}
                onNodeClick={(_, node) => choose(node.id as Kind)}
                onNodeDragStart={(_, node) => choose(node.id as Kind)}
                onNodeDragStop={(_, node) =>
                    edit({ ...d, positions: { ...d.positions, [node.id]: node.position } })
                }
                onEdgeClick={(_, edge) => {
                    if (!locked) edit({ ...d, links: d.links.filter(([a, b]) => a + '-' + b !== edge.id) });
                }}
                onConnect={({ source, target }) => {
                    if (!source || !target || locked) return;
                    const a = source as Kind,
                        b = target as Kind;
                    const issue = connectionIssue(a, b);
                    if (issue) return notify(issue);
                    edit({ ...d, links: [...d.links.filter(([x, y]) => x !== a && y !== b), [a, b]] });
                }}
            >
                <Background color="var(--dots)" gap={20} size={1.1} />
            </ReactFlow>
            <div className="ac-zoom">
                <button aria-label="Zoom out" onClick={() => instance?.zoomOut()}>
                    <Icon i="minus" />
                </button>
                <button aria-label="Fit diagram" onClick={() => instance?.fitView(options)}>
                    <Icon i="fit" />
                </button>
                <button aria-label="Zoom in" onClick={() => instance?.zoomIn()}>
                    <Icon i="plus" />
                </button>
            </div>
        </div>
    );
}
