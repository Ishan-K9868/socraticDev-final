import { localAnalysis } from './useCodeAnalysis';
import { useMemo, useEffect, useState } from 'react';
import CallGraphView from './CallGraphView';
import type { CallGraph, ExecutionTrace, GraphNode, GraphEdge, LanguageId } from './types';

function build(trace: ExecutionTrace, source: CallGraph | null) {
    const nodes: GraphNode[] = source?.nodes.filter(n => n.line) || [];
    const edges: GraphEdge[] = source?.edges.filter(e => nodes.some(n => n.id === e.to)) || [];
    const events: { index: number; id: string; from?: string }[] = [];
    const frames: string[][] = [];
    let last: string[] = [];
    trace.steps.forEach((step, index) => {
        const current = step.callStack.map((frame, depth) => {
            if (frame === trace.steps[index - 1]?.callStack[depth] && last[depth]) return last[depth];
            const name = ['<module>', 'Program'].includes(frame) ? 'Program' : frame;
            const matches = nodes.filter(n => n.name === name);
            const node = matches.find(n => n.line === step.line) || matches[0];
            if (node) return node.id;
            const id = 'frame' + nodes.length;
            nodes.push({ id, name, line: step.line, type: name === 'Program' ? 'module' : 'function' });
            return id;
        });
        current.forEach((id, depth) => {
            const entry = depth === current.length - 1 && step.action === 'call' && step.description.startsWith('Enter ');
            if (last[depth] === id && !entry) return;
            const from = current[depth - 1];
            events.push({ index, id, from });
            if (from && !edges.some(e => e.from === from && e.to === id && e.type === 'calls')) {
                edges.push({ from, to: id, type: 'calls' });
            }
        });
        frames.push(current);
        last = current;
    });
    return { graph: { nodes, edges }, events, frames };
}

export interface Activity {
    count: Map<string, number>;
    links: Set<string>;
    active: string[];
}

export function LiveCalls({ trace, index, source, jump, code, language }: {
    language: LanguageId; code: string;
    trace: ExecutionTrace; index: number; source: CallGraph | null; jump: (index: number) => void;
}) {
    const [parsed, setParsed] = useState(source);
    useEffect(() => {
        if (source) return;
        const controller = new AbortController();
        localAnalysis('graph', language, code, controller.signal).then(result => {
            if ('nodes' in result && !controller.signal.aborted) setParsed(result);
        }).catch(() => { /* A valid execution can outpace the installed grammar. Keep the observed calls. */ });
        return () => controller.abort();
    }, [code, language, source]);
    const { graph, frames, events } = useMemo(() => build(trace, parsed), [parsed, trace]);
    const active = frames[index];
    const count = new Map<string, number>();
    const links = new Set<string>();
    for (const event of events) {
        if (event.index > index) break;
        count.set(event.id, (count.get(event.id) || 0) + 1);
        if (event.from) links.add(event.from + '/' + event.id);
    }
    return <CallGraphView graph={graph} selected={active[active.length - 1]} activity={{ count, links, active }}
        select={id => {
            const match = events.find(e => e.id === id && e.index > index) || events.find(e => e.id === id);
            if (match) jump(match.index);
        }} />;
}
