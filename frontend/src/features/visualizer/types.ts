// Code Visualizer Types

export interface GraphNode {
    id: string;
    name: string;
    type: 'function' | 'class' | 'method' | 'variable' | 'module';
    line: number | null;
    endLine?: number;
    code?: string;
}

export interface GraphEdge {
    from: string;
    to: string;
    type: 'calls' | 'imports' | 'extends' | 'uses';
    label?: string;
}

export interface CallGraph {
    nodes: GraphNode[];
    edges: GraphEdge[];
    meta?: AnalysisMeta;
}

export interface Heap {
    roots: Record<string, string>;
    objects: { id: string; kind: 'array' | 'object' | 'map'; entries: [string, string, string | null][]; partial?: boolean }[];
}

export interface ExecutionStep {
    /** Formatted by the guest after evaluating the expression exactly once. */
    returnValue?: string;
    parameters?: string[];
    conditionMet?: boolean;
    heap?: Heap;
    line: number;
    action: 'execute' | 'call' | 'return' | 'assign' | 'condition' | 'loop';
    description: string;
    variables: Record<string, unknown>;
    callStack: string[];
    output?: string;
    highlight?: boolean;
}

export interface ExecutionTrace {
    steps: ExecutionStep[];
    finalOutput: string;
    stderr?: string;
    error?: string;
    error_code?: 'compile_error' | 'invalid_request' | 'timeout' | 'sandbox_blocked' | 'runtime_error' | 'internal_error';
    meta?: AnalysisMeta;
}

export interface AnalysisMeta {
    engine: string;
    truncated: boolean;
    limits: {
        max_steps: number;
        timeout_ms: number;
    };
    duration_ms: number;
}

export const SUPPORTED_VISUALIZER_LANGUAGES = [
    { id: 'python', name: 'Python', extension: 'py', runtime: 'CPython' },
    { id: 'javascript', name: 'JavaScript', extension: 'js', runtime: 'QuickJS' },
    { id: 'typescript', name: 'TypeScript', extension: 'ts', runtime: 'QuickJS' },
    { id: 'java', name: 'Java', extension: 'java', runtime: 'OpenJDK 21' },
    { id: 'c', name: 'C', extension: 'c', runtime: null },
    { id: 'cpp', name: 'C++', extension: 'cpp', runtime: 'GCC C++20' },
    { id: 'csharp', name: 'C#', extension: 'cs', runtime: null },
    { id: 'go', name: 'Go', extension: 'go', runtime: null },
    { id: 'rust', name: 'Rust', extension: 'rs', runtime: null },
    { id: 'ruby', name: 'Ruby', extension: 'rb', runtime: null },
] as const;

export type LanguageId = typeof SUPPORTED_VISUALIZER_LANGUAGES[number]['id'];
export type AnalysisMode = 'graph' | 'execution';
export const MAX_CHARS = 50000;
export const MAX_STEPS = 1000;
export const TIMEOUT_MS = 3000;
