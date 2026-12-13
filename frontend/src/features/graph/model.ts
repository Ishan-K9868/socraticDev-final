export type NodeInfo = {
    id: string;
    label: string;
    file_path: string;
    type: string;
    start_line?: number;
    end_line?: number;
    unresolved?: string[];
    parse_error?: boolean;
    members?: string[];
};
export type Link = {
    source: string;
    target: string;
    type: string;
    line?: number;
    count?: number;
};
export type SearchSource = { project: string; token: string };
export type Hit = {
    file_path: string;
    start_line: number;
    end_line: number;
    keyword: boolean;
    cosine: number | null;
};
export type Data = {
    search?: SearchSource;
    nodes: NodeInfo[];
    edges: Link[];
    stats?: { truncated: boolean };
};
export type Mode =
    'Folders' | 'Clusters' | 'Files' | 'Symbols' | 'Calls' | 'Cycles';
export type Options = {
    similar?: Hit[];
    compact?: boolean;
    folderDepth?: number;
    mode: Mode;
    external: boolean;
    isolated: boolean;
    focus: string;
    depth: number;
    direction: 'Both' | 'Impact' | 'Dependencies';
    group?: string[];
    to: string;
    page: number;
    grid: boolean;
};
export type Index = Map<string, Link[]>;
export function index(edges: Link[], reverse = false) {
    const map: Index = new Map();
    for (const edge of edges) {
        const id = reverse ? edge.target : edge.source;
        if (!map.has(id)) map.set(id, []);
        map.get(id)!.push(edge);
    }
    return map;
}
// Shortest unweighted paths. Mark the origin visited even for recursive calls.
export function walk(root: string, adj: Index, reverse = false) {
    const distance = new Map([[root, 0]]),
        parent = new Map<string, string>(),
        queue = [root];
    for (let i = 0; i < queue.length; i++) {
        const at = queue[i];
        for (const e of adj.get(at) || []) {
            const id = reverse ? e.source : e.target;
            if (distance.has(id)) continue;
            parent.set(id, at);
            distance.set(id, distance.get(at)! + 1);
            queue.push(id);
        }
    }
    return { distance, parent };
}
// Iterative Kosaraju avoids overflowing the JS stack on long chains.
export function cycles(nodes: NodeInfo[], out: Index, incoming: Index) {
    const visited = new Set<string>(),
        order: string[] = [];
    for (const n of nodes) {
        if (visited.has(n.id)) continue;
        const stack: [string, number][] = [[n.id, 0]];
        visited.add(n.id);
        while (stack.length) {
            const top = stack[stack.length - 1],
                next = out.get(top[0])?.[top[1]++];
            if (!next) {
                order.push(top[0]);
                stack.pop();
            } else if (!visited.has(next.target)) {
                visited.add(next.target);
                stack.push([next.target, 0]);
            }
        }
    }
    const parts = new Map<string, number>();
    let count = 0;
    while (order.length) {
        const id = order.pop()!;
        if (!visited.delete(id)) continue;
        const group = [id];
        for (let j = 0; j < group.length; j++)
            for (const e of incoming.get(group[j]) || [])
                if (visited.delete(e.source)) group.push(e.source);
        if (group.length > 1 || out.get(id)?.some((e) => e.target === id)) {
            count++;
            for (const member of group) parts.set(member, count);
        }
    }
    return parts;
}
export const PAGE = 48;
export type Point = { x: number; y: number };
export type Scene = {
    nodes: (NodeInfo & Point)[];
    edges: (Link & { points: Point[] })[];
    total: number;
    links: number;
    path: string[];
    cycleCount: number;
    scope: Data;
    impact: [string, number][];
};

const colors: Record<string, string> = {
    FILE: '#7bbdff',
    FUNCTION: '#66dfba',
    CLASS: '#ffbb79',
    EXTERNAL_MODULE: '#bca5fe',
    FOLDER: '#ffab73',
    CLUSTER: '#a99fff',
    IMPORT: '#cfa6ff',
};
export const tint = (n: NodeInfo) => colors[n.type] || '#c3cddb';
