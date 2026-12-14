import { readHeap } from './memory';
import { useState, useCallback, useRef, useEffect } from 'react';
import { CallGraph, ExecutionTrace, LanguageId, AnalysisMode, ExecutionStep, MAX_CHARS, MAX_STEPS, TIMEOUT_MS } from './types';
import { useAnalytics } from '../analytics/useAnalytics';
import { graphragAPI } from '../../services/graphrag-api';


function toPositiveInt(value: unknown, fallback = 1): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function sanitizeTrace(raw: Partial<ExecutionTrace>): ExecutionTrace {
    const rawSteps = Array.isArray(raw?.steps) ? raw.steps : [];
    const validActions = new Set(['execute', 'call', 'return', 'assign', 'condition', 'loop']);

    const steps: ExecutionStep[] = rawSteps
        .map((item: ExecutionStep) => {
            const line = toPositiveInt(item?.line, 0);
            const description = typeof item?.description === 'string' ? item.description.trim() : '';
            if (!line || !description) return null;

            const action = typeof item?.action === 'string' && validActions.has(item.action)
                ? item.action
                : 'execute';

            const variables = item?.variables && typeof item.variables === 'object' ? item.variables : {};
            const callStack = Array.isArray(item?.callStack) ? item.callStack.map((v: unknown) => String(v)) : [];
            const output = item?.output == null ? undefined : String(item.output);

            const returnValue = typeof item.returnValue === 'string' ? item.returnValue.slice(0, 240) : undefined;
            return { line, action, description, variables, callStack, output, returnValue, conditionMet: typeof item.conditionMet === 'boolean' ? item.conditionMet : undefined, heap: readHeap(item.heap) } as ExecutionStep;
        })
        .filter((s: ExecutionStep | null): s is ExecutionStep => s !== null);

    const meta = raw?.meta && typeof raw.meta === 'object'
        ? {
            engine: String(raw.meta.engine || 'python_deterministic'),
            truncated: Boolean(raw.meta.truncated),
            limits: {
                max_steps: toPositiveInt(raw.meta?.limits?.max_steps, MAX_STEPS),
                timeout_ms: toPositiveInt(raw.meta?.limits?.timeout_ms, TIMEOUT_MS),
            },
            duration_ms: Math.max(0, Number(raw.meta.duration_ms) || 0),
        }
        : undefined;

    return {
        steps,
        stderr: typeof raw?.stderr === 'string' ? raw.stderr : undefined,
        finalOutput: typeof raw?.finalOutput === 'string' ? raw.finalOutput : '',
        error: typeof raw?.error === 'string' ? raw.error : undefined,
        error_code: typeof raw?.error_code === 'string' ? raw.error_code : undefined,
        meta,
    };
}

export function localAnalysis(mode: AnalysisMode, language: LanguageId, code: string, signal: AbortSignal) {
    return new Promise<CallGraph | ExecutionTrace>((resolve, reject) => {
        const worker = mode === 'graph'
            ? new Worker(new URL('./graph.worker.ts', import.meta.url), { type: 'module' })
            : new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' });
        const stop = () => {
            worker.terminate();
            clearTimeout(timer);
            signal.removeEventListener('abort', cancel);
        };
        const cancel = () => { stop(); reject(new Error('Cancelled')); };
        const timer = setTimeout(() => { stop(); reject(new Error('Worker timed out. Try a shorter program.')); }, 20000);
        signal.addEventListener('abort', cancel);
        worker.onerror = () => { stop(); reject(new Error('Could not load the analyzer. Check your connection and retry.')); };
        worker.onmessage = ({ data }) => {
            stop();
            if (data.error) reject(new Error(data.error));
            else resolve(data.result);
        };
        worker.postMessage({ code, language, mode });
    });
}

export function useCodeAnalysis() {
    const { recordVisualizerRun } = useAnalytics();
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [callGraph, setCallGraph] = useState<CallGraph | null>(null);
    const [executionTrace, setExecutionTrace] = useState<ExecutionTrace | null>(null);
    const [error, setError] = useState('');
    const pending = useRef<AbortController>();

    useEffect(() => () => pending.current?.abort(), []);

    const reset = useCallback((clear = true) => {
        pending.current?.abort();
        if (clear) {
            setCallGraph(null);
            setExecutionTrace(null);
        }
        setError('');
        setIsAnalyzing(false);
    }, []);

    const analyze = useCallback(async (mode: AnalysisMode, language: LanguageId, code: string, stdin = '', record = true) => {
        reset(false);
        if (!code.trim()) return setError('Enter some code first.');
        if (code.length > MAX_CHARS) return setError('Use a snippet of up to 50,000 characters.');
        const controller = new AbortController();
        pending.current = controller;
        const { signal } = controller;
        setIsAnalyzing(true);
        if (mode === 'execution') setExecutionTrace(null);
        try {
            const compiled = language === 'java' || language === 'cpp';
            const result = mode === 'execution' && (language === 'python' || compiled)
                ? sanitizeTrace(await graphragAPI.analyzeVisualizer({
                    mode, language, code, max_steps: MAX_STEPS, timeout_ms: compiled ? 8000 : TIMEOUT_MS, allow_execution: true,
                    ...(compiled && { stdin, record_trace: record }),
                }, signal))
                : await localAnalysis(mode, language, code, signal);
            if (signal.aborted) return;
            if ('nodes' in result) setCallGraph(result);
            else if (result.steps.length || (compiled && !record && (!result.error || result.finalOutput))) {
                setExecutionTrace(result);
                recordVisualizerRun({ success: !result.error && !result.meta?.truncated });
            }
            else setError(result.error || 'No executable steps found.');
        } catch (e) {
            if (!signal.aborted) setError(e instanceof Error ? e.message : 'Analysis failed.');
        } finally {
            if (!signal.aborted) setIsAnalyzing(false);
        }
    }, [reset, recordVisualizerRun]);

    return { isAnalyzing, callGraph, executionTrace, error, analyze, reset };
}
