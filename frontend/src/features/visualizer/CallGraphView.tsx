import type { Activity } from './LiveCalls';
import { useMemo, useState, useEffect, useRef } from 'react';
import ReactFlow, { Background, Controls, Handle, MarkerType, Position, useNodesState, type Edge,
    BaseEdge, type EdgeProps, type NodeProps, type ReactFlowInstance } from 'reactflow';
import dagre from '@dagrejs/dagre';
import 'reactflow/dist/style.css';
import type { CallGraph, GraphNode } from './types';
import { Icon } from './Icon';

const kind = (node: GraphNode) => node.line ? node.type : node.type === 'module' ? 'import' : 'external';
const badges = { function: 'ƒ', class: 'C', method: 'm', module: '{}', variable: 'v', external: '↗', import: '↓' };
const width = 182;
const height = 68;

function SymbolCard({ data }: NodeProps<GraphNode & { recursive: boolean; visits?: number }>) {
    return <div className={'vz-symbol vz-' + kind(data)} style={{ width, height }} title={data.name}>
        <Handle type="target" position={Position.Top} />
        <span>{badges[kind(data)]}</span>
        <div><strong>{data.name}</strong><small>{data.visits === undefined ? kind(data) : data.visits + '×'} {data.line && ' · L' + data.line} {data.recursive && ' · ↻'}</small></div>
        <Handle type="source" position={Position.Bottom} />
    </div>;
}
type Point = { x: number; y: number };

function RoutedEdge({ sourceX, sourceY, targetX, targetY, markerEnd, style, data }: EdgeProps<Point[]>) {
    // Preserve Dagre's waypoints for links spanning multiple rows of cards.
    const points = [...(data || []), { x: targetX, y: targetY }];
    let path = `M ${sourceX} ${sourceY}`;
    for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        path += ` Q ${a.x} ${a.y} ${(a.x + b.x) / 2} ${(a.y + b.y) / 2}`;
    }
    path += ` L ${targetX} ${targetY}`;
    return <BaseEdge path={path} markerEnd={markerEnd} style={style} />;
}

const edgeTypes = { routed: RoutedEdge };
const nodeTypes = { symbol: SymbolCard };
const fit = { padding: 0.2, maxZoom: 1.2 };

function layout(graph: CallGraph, external: boolean) {
    const g = new dagre.graphlib.Graph().setGraph({ rankdir: 'TB', ranksep: 70, nodesep: 34 });
    g.setDefaultEdgeLabel(() => ({}));
    const nodes = graph.nodes.filter(n => external || n.line);
    for (const n of nodes) g.setNode(n.id, { width, height });
    const edges: Edge[] = [];
    const recursive = new Set<string>();
    for (const { from, to, type } of graph.edges) {
        if (!g.hasNode(from) || !g.hasNode(to)) continue;
        if (from === to) { recursive.add(from); continue; }
        g.setEdge(from, to);
        edges.push({ id: [from, to, type].join('/'), source: from, target: to,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: '#97959e' },
            style: { strokeWidth: 1.65, stroke: '#97959e', strokeDasharray: type === 'calls' ? undefined : '5 5' },
            label: type === 'extends' ? 'extends' : undefined,
        });
    }
    dagre.layout(g);
    for (const edge of edges) {
        const points = g.edge(edge.source, edge.target).points;
        if (points.length > 3) {
            edge.type = 'routed';
            edge.data = points.slice(1, -1);
        }
    }
    return { edges, nodes: nodes.map(node => {
        const { x, y } = g.node(node.id);
        return { id: node.id, type: 'symbol', data: { ...node, recursive: recursive.has(node.id) },
            position: { x: x - width / 2, y: y - height / 2 } };
    }) };
}

interface Props {
    graph: CallGraph;
    activity?: Activity;
    selected?: string;
    select: (id?: string, line?: number) => void;
}

export default function CallGraphView({ graph, selected, select, activity }: Props) {
    const container = useRef<HTMLDivElement>(null);
    const [external, setExternal] = useState(true);
    const [instance, setInstance] = useState<ReactFlowInstance>();
    const model = useMemo(() => layout(graph, external), [graph, external]);
    const [nodes, setNodes, onNodesChange] = useNodesState(model.nodes);
    const current = model.nodes.find(n => n.id === selected)?.data;
    useEffect(() => { setNodes(model.nodes); }, [model, setNodes]);
    useEffect(() => {
        if (!instance || !container.current) return;
        let id = 0;
        const observer = new ResizeObserver(() => {
            cancelAnimationFrame(id);
            id = requestAnimationFrame(() => instance.fitView(fit));
        });
        observer.observe(container.current);
        return () => { observer.disconnect(); cancelAnimationFrame(id); };
    }, [model, instance]);
    const connected = graph.edges.filter(e => e.from === selected || e.to === selected);
    const related = new Set(connected.flatMap(e => [e.from, e.to]));
    const active = nodes.map(n => ({ ...n,
        data: activity ? { ...n.data, visits: activity.count.get(n.id) || 0 } : n.data,
        className: activity ? n.id === selected ? 'vz-focused' : activity.active.includes(n.id) ? 'vz-onstack'
            : activity.count.has(n.id) ? '' : 'vz-dim' : n.id === selected ? 'vz-focused' :
        current && !related.has(n.id) ? 'vz-dim' : '' }));
    const moved = new Set(nodes.filter((n, i) => n.position.x !== model.nodes[i]?.position.x
        || n.position.y !== model.nodes[i]?.position.y).map(n => n.id));
    const edges = model.edges.map(e => ({
        ...e, type: moved.has(e.source) || moved.has(e.target) ? 'default' : e.type,
        animated: !!activity?.active.some((id, i) => id === e.target && activity.active[i - 1] === e.source),
        className: activity ? activity.links.has(e.source + '/' + e.target) ? 'vz-taken' : 'vz-dim' : current && e.source !== selected && e.target !== selected ? 'vz-dim' : '',
        style: { ...e.style, ...(e.source === selected || e.target === selected ? { stroke: 'var(--accent)', strokeWidth: 2.3 } : {}) },
    }));
    return <>
        <div className="vz-bar vz-info">
            <b>{nodes.length} nodes</b> · {graph.edges.filter(e => model.nodes.some(n => n.id === e.to)).length} links
            <span className="vz-push" />
            {activity ? <span>Recorded calls · Lighter paths unvisited</span> : <label><input type="checkbox" checked={external} onChange={() => { select(); setExternal(!external); }} /> External</label>}
        </div>
        <div className="vz-canvas" ref={container}>
            <ReactFlow nodes={active} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onNodesChange={onNodesChange}
                onInit={setInstance} fitView fitViewOptions={fit} minZoom={0.08} maxZoom={2.2}
                onNodeClick={(_, n) => select(n.id, n.data.line || Number(graph.edges.find(e => e.to === n.id)?.label) || undefined)}
                onPaneClick={() => select()} nodesConnectable={false} deleteKeyCode={null}>
                <Background gap={20} size={1.3} color="var(--vz-dot)" />
                <Controls showInteractive={false} fitViewOptions={fit} />
            </ReactFlow>
        </div>
        <div className="vz-inspector">
            {graph.meta?.truncated && <p role="alert">Graph limited to 120 nodes and 240 links.</p>}
            {activity ? <><strong>Active stack</strong>
                <div className="vz-stack">{activity.active.map((id, i) => <span key={i}>{graph.nodes.find(n => n.id === id)?.name}</span>)}</div>
            </> : current ? <>
                <strong>{current.name}</strong> · {kind(current)} {current.line && ' · Line ' + current.line}
                <div className="vz-links">
                    {connected.map(e => {
                        const next = model.nodes.find(n => n.id === (e.from === selected ? e.to : e.from));
                        if (!next) return null;
                        const relation = e.from === e.to ? 'Recursive' : e.from === selected ? (e.type === 'uses' ? 'Member' : e.type) :
                            e.type === 'calls' ? 'Called by' : e.type === 'uses' ? 'Member of' : 'From';
                        return <button key={[e.from,e.to,e.type].join()} onClick={() => select(next.id, next.data.line || Number(e.label))}>
                            {relation} {next.data.name}</button>;
                    })}
                    {!connected.length && 'No direct links found.'}
                </div>
            </> : <>
                <strong>{graph.nodes.length === 1 && !graph.edges.length ? 'No direct calls found' : 'Explore the call graph'}</strong>
                <p>{graph.nodes.length === 1 && !graph.edges.length ? 'Try defining and calling a function.' :
                    'Select a node to jump to its source. Dashed links show imports, members or inheritance.'}</p>
            </>}
        </div>
        <div className="vz-bar vz-bottom"><Icon name="graph" /> {activity ? 'Select a function to jump to its next call.' : 'Static analysis · Dynamic calls may be unresolved'}</div>
    </>;
}
