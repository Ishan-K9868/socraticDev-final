import dagre from '@dagrejs/dagre';
import { UndirectedGraph } from 'graphology';
import louvain from 'graphology-communities-louvain';
import {
    cycles,
    index,
    walk,
    PAGE,
    Data,
    Options,
    Scene,
    NodeInfo,
    Link,
} from './model';

function aggregate(data: Data, cluster: boolean, opt: Options): Data {
    const dirs = data.nodes.map((n) =>
        (n.file_path || '').split('\\').join('/').split('/').slice(0, -1),
    );
    // Collapse deep package trees until the overview fits. The user can
    // still inspect any depth or expand a group into its member files.
    let depth = opt.folderDepth || 1;
    if (!cluster && !opt.folderDepth) {
        for (let level = 2; level <= 12; level++) {
            const count = new Set(
                dirs.map((parts) => parts.slice(0, level).join('/')),
            ).size;
            if (count > (opt.compact ? 8 : 16)) break;
            depth = level;
        }
    }
    let labels: Record<string, number> = {};
    if (cluster) {
        const g = new UndirectedGraph();
        for (const n of data.nodes) g.addNode(n.id);
        for (const e of data.edges)
            if (e.source !== e.target) g.mergeEdge(e.source, e.target);
        labels = louvain(g, { randomWalk: false });
    }
    const key = new Map<string, string>(),
        groups = new Map<string, NodeInfo>();
    for (const [idx, n] of data.nodes.entries()) {
        const dir = dirs[idx].slice(0, depth).join('/') || 'Project root';
        const label =
            n.type === 'EXTERNAL_MODULE'
                ? 'Packages'
                : cluster
                  ? 'Cluster ' + (labels[n.id] + 1)
                  : dir;
        const id = 'group:' + label;
        key.set(n.id, id);
        if (!groups.has(id))
            groups.set(id, {
                label,
                id,
                type: cluster ? 'CLUSTER' : 'FOLDER',
                members: [],
                file_path: label,
            });
        groups.get(id)!.members!.push(n.id);
    }
    const merged = new Map<string, Link>();
    for (const edge of data.edges) {
        const source = key.get(edge.source)!,
            target = key.get(edge.target)!;
        if (source === target) continue;
        const id = JSON.stringify([source, target]);
        const link = merged.get(id) || {
            source,
            target,
            count: 0,
            type: 'IMPORTS',
        };
        link.count = (link.count || 0) + 1;
        merged.set(id, link);
    }
    return { nodes: [...groups.values()], edges: [...merged.values()] };
}
function project(data: Data, opt: Options): Scene {
    const { mode, focus, depth, direction, to } = opt;
    const symbols = mode === 'Symbols',
        calls = mode === 'Calls';
    let nodes = data.nodes.filter((n) =>
        n.type === 'EXTERNAL_MODULE'
            ? opt.external
            : symbols || n.type === 'FILE' || (calls && n.type === 'FUNCTION'),
    );
    const ids = new Set(nodes.map((n) => n.id));
    let edges = data.edges.filter(
        (e) =>
            ids.has(e.source) &&
            ids.has(e.target) &&
            (symbols || e.type === (calls ? 'CALLS' : 'IMPORTS')),
    );
    if (mode === 'Folders' || mode === 'Clusters')
        ({ nodes, edges } = aggregate(
            { nodes, edges },
            mode === 'Clusters',
            opt,
        ));
    let relevant = edges.filter((e) => e.type !== 'DEFINES');
    let out = index(relevant),
        incoming = index(relevant, true);
    const components = cycles(nodes, out, incoming);
    if (mode === 'Cycles') {
        nodes = nodes.filter((n) => components.has(n.id));
        edges = edges.filter(
            (e) =>
                components.has(e.source) &&
                components.get(e.source) === components.get(e.target),
        );
    }
    if (mode === 'Cycles') {
        relevant = edges;
        out = index(relevant);
        incoming = index(relevant, true);
    }
    const degree = new Map<string, number>();
    for (const e of edges)
        for (const id of [e.source, e.target])
            degree.set(id, (degree.get(id) || 0) + 1);
    if (!opt.isolated || calls) nodes = nodes.filter((n) => degree.has(n.id));
    nodes.sort(
        (a, b) =>
            (degree.get(b.id) || 0) - (degree.get(a.id) || 0) ||
            a.label.localeCompare(b.label),
    );
    const scope = { nodes, edges };
    const path: string[] = [];
    const impact: [string, number][] = [];
    if (focus) {
        const back = walk(focus, incoming, true),
            forward = walk(focus, out);
        for (const pair of back.distance)
            if (pair[0] !== focus) impact.push(pair);
        if (to && forward.distance.has(to)) {
            for (
                let id: string | undefined = to;
                id;
                id = forward.parent.get(id)
            )
                path.push(id);
            path.reverse();
        }
        if (to) {
            const lookup = new Map(nodes.map((n) => [n.id, n]));
            nodes = path.map((id) => lookup.get(id)!).filter(Boolean);
            const next = new Map(path.map((id, i) => [id, path[i + 1]]));
            edges = edges.filter((e) => next.get(e.source) === e.target);
        } else {
            // Include ownership in the visual neighborhood only.
            const a = symbols ? walk(focus, index(edges)) : forward,
                b = symbols ? walk(focus, index(edges, true), true) : back;
            nodes = nodes.filter(
                (n) =>
                    (direction !== 'Dependencies' &&
                        (b.distance.get(n.id) ?? Infinity) <= depth) ||
                    (direction !== 'Impact' &&
                        (a.distance.get(n.id) ?? Infinity) <= depth),
            );
            nodes.sort((x, y) =>
                x.id === focus ? -1 : y.id === focus ? 1 : 0,
            );
        }
    } else if (opt.group) {
        const members = new Set(opt.group);
        nodes = nodes.filter((n) => members.has(n.id));
    }
    // Inferred links only affect the display, after all directed traversal.
    if (mode === 'Files' && focus && !to && opt.similar) {
        const matches = new Set(opt.similar.map((hit) => hit.file_path));
        const related = scope.nodes.filter(
            (n) => n.id !== focus && matches.has(n.file_path),
        );
        const priority = new Set([focus, ...related.map((n) => n.id)]);
        nodes = [
            ...nodes.filter((n) => n.id === focus),
            ...related,
            ...nodes.filter((n) => !priority.has(n.id)),
        ];
        const adjacent = new Set(
            edges.flatMap((e) =>
                e.source === focus
                    ? [e.target]
                    : e.target === focus
                      ? [e.source]
                      : [],
            ),
        );
        const inferred = related
            .filter((n) => !adjacent.has(n.id))
            .map((n) => ({ source: focus, target: n.id, type: 'SIMILAR' }));
        edges = [...inferred, ...edges];
    }
    const total = nodes.length;
    const page = nodes.slice(opt.page * PAGE, (opt.page + 1) * PAGE);
    if (focus && opt.page && nodes[0]?.id === focus) page.unshift(nodes[0]);
    const keep = new Set(page.map((n) => n.id));
    const links = edges.filter((e) => keep.has(e.source) && keep.has(e.target));
    const visible = links.slice(0, 150);
    let grid =
        opt.grid || !links.length || page.length > 28 || links.length > 65;
    const g = new dagre.graphlib.Graph()
        .setGraph({
            rankdir: opt.compact ? 'TB' : 'LR',
            nodesep: 36,
            ranksep: 84,
            ranker: 'longest-path',
        })
        .setDefaultEdgeLabel(() => ({}));
    if (!grid) {
        for (const n of page) g.setNode(n.id, { width: 198, height: 66 });
        for (const e of visible) g.setEdge(e.source, e.target);
        dagre.layout(g);
        // Fold long chains and wide fan-outs that would shrink labels to dots.
        grid =
            (g.graph().width || 0) > (opt.compact ? 720 : 1850) ||
            (g.graph().height || 0) > 1190;
    }
    const cols = Math.ceil(Math.sqrt(page.length * (opt.compact ? 0.3 : 0.86)));
    const placed = page.map((n, i) => ({
        ...n,
        ...(grid
            ? { x: (i % cols) * 254, y: Math.floor(i / cols) * 134 }
            : g.node(n.id)),
    }));
    return {
        scope,
        total,
        links: links.length,
        nodes: placed,
        edges: visible.map((e) => ({
            ...e,
            points: grid ? [] : g.edge(e.source, e.target).points,
        })),
        impact,
        path,
        cycleCount: new Set(components.values()).size,
    };
}
self.onmessage = ({ data }: { data: { source: Data; options: Options } }) => {
    try {
        self.postMessage({ scene: project(data.source, data.options) });
    } catch {
        self.postMessage({
            error: 'Could not lay out these relationships. Try the grid layout.',
        });
    }
};
