import type { Heap } from './types';

// The VM boundary is untrusted. Only bounded primitive fields reach the renderer.
export function readHeap(raw: unknown): Heap | undefined {
    if (!raw || typeof raw !== 'object' || !('objects' in raw) || !Array.isArray(raw.objects)
        || !('roots' in raw) || !raw.roots || typeof raw.roots !== 'object') return;
    const objects: Heap['objects'] = [];
    const ids = new Set<string>();
    for (const obj of raw.objects.slice(0, 16)) {
        if (!obj || typeof obj.id !== 'string' || !/^\d{1,7}$/.test(obj.id) || ids.has(obj.id)
            || !Array.isArray(obj.entries)) continue;
        ids.add(obj.id);
        const entries: Heap['objects'][number]['entries'] = [];
        for (const item of obj.entries.slice(0, 20)) {
            if (!Array.isArray(item) || typeof item[0] !== 'string' || typeof item[1] !== 'string') continue;
            entries.push([item[0].slice(0, 40), item[1].slice(0, 52), typeof item[2] === 'string' ? item[2].slice(0, 7) : null]);
        }
        objects.push({ id: obj.id, kind: obj.kind === 'array' || obj.kind === 'map' ? obj.kind : 'object', entries, partial: !!obj.partial });
    }
    const roots: Record<string, string> = Object.create(null);
    for (const [name, id] of Object.entries(raw.roots).slice(0, 50)) {
        if (typeof id === 'string' && ids.has(id)) roots[name] = id;
    }
    if (objects.length) return { roots, objects };
}
