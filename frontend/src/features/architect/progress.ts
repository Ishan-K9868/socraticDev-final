import { incidents, kinds, min, max, type Work, type Design, type Kind, type Report } from './model';

const prefix = 'architect.v1.';
export interface RecordEntry {
    design: Design;
    work: Work;
    last?: Pick<Report, 'cost' | 'latency' | 'delivered' | 'total' | 'stars'>;
    best?: number;
}
const memory = new Map<string, string>();
export function save(id: string, data: RecordEntry | string) {
    const value = JSON.stringify(data);
    try {
        localStorage.setItem(prefix + id, value);
        memory.delete(id);
        return true;
    } catch {
        memory.set(id, value);
        return false;
    }
}
function read(id: string) {
    try {
        return JSON.parse(memory.get(id) ?? localStorage.getItem(prefix + id) ?? 'null');
    } catch {
        return null;
    }
}
export const recent = () => read('recent');
export function load(id: string): RecordEntry | undefined {
    try {
        const entry = read(id) as RecordEntry;
        if (!entry) return;
        const {
            design: { pools, links, positions },
            work: w,
            best,
            last,
        } = entry;
        if (
            pools.client !== 1 ||
            !Object.keys(pools).every((key) => {
                const k = key as Kind,
                    n = pools[k]!;
                return kinds.includes(k) && Number.isInteger(n) && n >= min(k) && n <= max(k);
            })
        )
            return;
        if (
            !Array.isArray(links) ||
            !links.every(([a, b]) => kinds.includes(a) && kinds.includes(b) && pools[a] && pools[b])
        )
            return;
        if (!Object.values(positions).every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))) return;
        if (
            !['db', 'files', 'search'].includes(w.store) ||
            !Object.keys(incidents).includes(w.incident) ||
            typeof w.async !== 'boolean' ||
            !Array.isArray(w.traffic) ||
            w.traffic.length !== 3 ||
            !w.traffic.every((n) => Number.isInteger(n) && n > 0 && n <= 5000) ||
            ![w.edge, w.cached, w.hot, w.reads].every((n) => Number.isInteger(n) && n >= 0 && n <= 100) ||
            ![w.noise, w.latency, w.budget].every((n) => Number.isInteger(n) && n >= 0 && n <= 5000) ||
            !w.latency ||
            !w.budget
        )
            return;
        if (best !== undefined && !Number.isFinite(best)) return;
        if (last && ![last.cost, last.latency, last.delivered, last.total, last.stars].every(Number.isFinite))
            return;
        return entry;
    } catch {
        return;
    }
}
