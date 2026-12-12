export type Files = Record<string, string>;
export type Mode = 'learn' | 'interview' | 'warmup';
export type Brief = {
    id: number;
    title: string;
    difficulty: string;
    track: string;
    language: string;
    ticket: string;
};
export type Challenge = Brief & {
    files: Files;
    examples: [unknown, unknown][];
    feature: string | null;
    featureExamples: unknown[];
    follow: string;
    hint: string | null;
};
export type Result = {
    kind: string;
    passed: boolean;
    input: unknown;
    expected: unknown;
    value?: unknown;
    error?: string;
};
export type Report = {
    results: Result[];
    reference: Files;
    explanation: string;
    source: string;
    score: number;
    regression: boolean;
};
export type Draft = { files: Files; tests: string; notes: string };
export type Summary = {
    id: string;
    mode: Mode;
    number: number;
    started: number;
    deadline: number | null;
    score: number | null;
    finished?: number;
};
export type Session = Summary & {
    draft: Draft;
    challenge: Challenge;
    revision: number;
    now: number;
    report: Report | null;
    assistant: boolean;
    frozen?: boolean;
};
export type Lobby = { cases: Brief[]; history: Summary[]; runner: boolean };

const root =
    (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '') + '/api/arena';
function deviceKey() {
    let key = localStorage.getItem('arena.device');
    if (!key) {
        key = Array.from(crypto.getRandomValues(new Uint8Array(32)), (v) =>
            v.toString(16).padStart(2, '0'),
        ).join('');
        localStorage.setItem('arena.device', key);
    }
    return key;
}
export async function request(
    path: string,
    body?: unknown,
    method = body ? 'POST' : 'GET',
    signal?: AbortSignal,
) {
    const r = await fetch(root + path, {
        method,
        headers: {
            'Content-Type': 'application/json',
            'X-Arena-Key': deviceKey(),
        },
        body: JSON.stringify(body),
        signal,
        cache: 'no-store',
    });
    if (!r.ok) {
        const e = await r.json().catch(() => null);
        throw new Error(
            typeof e?.detail === 'string'
                ? e.detail
                : 'Arena request failed (' +
                      r.status +
                      '). Check the API connection and input size.',
        );
    }
    return r;
}
export async function api<T>(
    path: string,
    body?: unknown,
    method?: string,
): Promise<T> {
    return (await request(path, body, method)).json();
}
export const modeLabel = {
    learn: 'Learn',
    interview: 'Interview',
    warmup: 'DSA warm-up',
};
export const message = (e: unknown) =>
    e instanceof Error ? e.message : 'Please try again.';
