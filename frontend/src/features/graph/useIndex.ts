import { useEffect, useState } from 'react';
import type { SearchSource, Hit } from './model';

export type Status = {
    state:
        | 'queued'
        | 'indexing'
        | 'ready'
        | 'empty'
        | 'offline'
        | 'stale'
        | 'missing'
        | 'error';
    done: number;
    total: number;
    skipped: number;
};
export type Results = {
    mode: 'keyword' | 'hybrid' | 'partial' | 'semantic' | 'expired';
    results: Hit[];
};

export async function request<T>(
    source: SearchSource,
    action: 'index' | 'retry' | 'discover',
    signal: AbortSignal,
    body?: object,
): Promise<T> {
    const root = import.meta.env.VITE_API_BASE_URL || '';
    const route = action === 'discover' ? 'discover' : 'index';
    const response = await fetch(
        root +
            '/api/query/' +
            route +
            '/' +
            encodeURIComponent(source.project) +
            (action === 'retry' ? '/retry' : ''),
        {
            method: action === 'index' ? 'GET' : 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Preview-Token': source.token,
            },
            body: body ? JSON.stringify(body) : undefined,
            signal,
            cache: 'no-store',
        },
    );
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
}

export function useIndex(project?: string, token?: string) {
    const [status, set] = useState<Status>();
    const [attempt, retry] = useState(0);
    useEffect(() => {
        if (!project) return;
        const controller = new AbortController();
        let timer: number;
        const fallback = { done: 0, total: 0, skipped: 0 };
        async function poll(first = false) {
            if (!project || !token) {
                set({ ...fallback, state: 'missing' });
                return;
            }
            try {
                const next = await request<Status>(
                    { project, token },
                    first && attempt ? 'retry' : 'index',
                    controller.signal,
                );
                if (controller.signal.aborted) return;
                set(next);
                if (['queued', 'indexing', 'offline'].includes(next.state))
                    timer = window.setTimeout(
                        poll,
                        next.state === 'offline' ? 8000 : 2500,
                    );
            } catch (e) {
                if (!controller.signal.aborted)
                    set({
                        ...fallback,
                        state:
                            e instanceof Error && e.message === '404'
                                ? 'missing'
                                : 'error',
                    });
            }
        }
        set(undefined);
        void poll(true);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [project, token, attempt]);
    return { status, retry: () => retry((i) => i + 1) };
}
