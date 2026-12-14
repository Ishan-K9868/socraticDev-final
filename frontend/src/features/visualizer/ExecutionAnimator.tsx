import { MemoryView } from './MemoryView';
import { LiveCalls } from './LiveCalls';
import { questions } from './questions';
import { Prediction } from './Prediction';
import { useEffect, useState, useRef, useMemo } from 'react';
import type { CallGraph, ExecutionTrace, LanguageId } from './types';
import { Icon } from './Icon';

interface Props {
    trace: ExecutionTrace;
    index: number;
    visit: number;
    seek: (index: number) => void;
    code: string;
    source: CallGraph | null;
    highlight: (line?: number) => void;
    language: LanguageId;
    practice: boolean;
}

export default function ExecutionAnimator({ trace, index, seek, code, visit, source: graph, practice, highlight, language }: Props) {
    const { steps } = trace;
    const panels = ['State', 'Memory', 'Live graph', 'Predict'] as const;
    const [panel, setPanel] = useState<typeof panels[number]>(practice ? 'Predict' : 'State');
    const rounds = useMemo(() => questions(trace), [trace]);
    useEffect(() => {
        if (panel === 'Predict' && rounds.length) seek(rounds[0].before);
    }, [panel, rounds, seek]);
    const [watch, setWatch] = useState('');
    const [speed, setSpeed] = useState(1);
    const [playing, setPlaying] = useState(false);
    useEffect(() => setPlaying(false), [visit]);
    const last = steps.length - 1;
    const step = steps[index];
    const prev = steps[index - 1];
    const outputRef = useRef<HTMLPreElement>(null);
    const output = index === last ? trace.finalOutput : steps.slice(0, index + 1).map(s => s.output).join('');
    const sameFrame = prev && prev.callStack.length === step.callStack.length &&
        prev.callStack.every((frame, i) => frame === step.callStack[i]);
    const vars = Object.entries(step.variables);
    const changes = useMemo(() => {
        if (!watch) return [];
        // Use only events already visited. Never reveal future values when scrubbing backwards.
        return steps.slice(0, index + 1).flatMap((event, i) => {
            if (!Object.prototype.hasOwnProperty.call(event.variables, watch)) return [];
            const previous = steps[i - 1];
            if (previous && previous.variables[watch] === event.variables[watch]
                && previous.callStack.length === event.callStack.length
                && previous.callStack.every((frame, j) => frame === event.callStack[j])) return [];
            return [{ index: i, value: String(event.variables[watch]), frame: event.callStack.slice(-1)[0] }];
        }).reverse();
    }, [steps, index, watch]);
    const compiled = language === 'java' || language === 'cpp';
    const active = step.callStack[step.callStack.length - 1] || 'program';
    const eventTitle = !compiled || step.action === 'call' ? step.description
        : step.action === 'return' ? `Return from ${active}`
        : prev && prev.callStack.length > step.callStack.length ? `Resume ${active}`
        : `Step through ${active}`;
    const source = code.split('\n')[step.line - 1];

    function jump(to: number) {
        setPlaying(false);
        seek(Math.max(0, Math.min(last, to)));
    }
    function toggle() {
        if (index === last) seek(0);
        setPlaying(!playing);
    }
    useEffect(() => {
        if (!playing) return;
        if (index === last) { setPlaying(false); return; }
        const id = setTimeout(() => seek(index + 1), 800 / speed);
        return () => clearTimeout(id);
    }, [index, last, playing, seek, speed]);
    useEffect(() => {
        const pre = outputRef.current;
        if (pre) pre.scrollTop = pre.scrollHeight;
    }, [output]);
    useEffect(() => {
        if (panel === 'Predict') return;
        function key(e: KeyboardEvent) {
            if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable],.monaco-editor')) return;
            if (e.key === 'ArrowLeft') jump(index - 1);
            else if (e.key === 'ArrowRight') jump(index + 1);
            else if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) toggle();
            else return;
            e.preventDefault();
        }
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    });

    return <div className="vz-playback">
        <div className="vz-tabs">{panels.map(option => <button key={option} aria-pressed={panel === option}
            onClick={() => { setPlaying(false); setPanel(option); }}>{option}</button>)}</div>
        {panel === 'Predict' ? <Prediction highlight={highlight} rounds={rounds} trace={trace} seek={seek} leave={() => setPanel('State')} /> : <>
        <div className="vz-transport">
            <div className="vz-bar">
                <b>Step {index + 1} / {steps.length}</b>
                <span className="vz-push" />
                <button aria-label="First step" disabled={!index} onClick={() => jump(0)}><Icon name="first" /></button>
                <button aria-label="Previous step" disabled={!index} onClick={() => jump(index - 1)}><Icon name="prev" /></button>
                <button className="vz-primary" aria-label={playing ? 'Pause' : 'Play'} disabled={!last} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} /></button>
                <button aria-label="Next step" disabled={index === last} onClick={() => jump(index + 1)}><Icon name="next" /></button>
                <button aria-label="Last step" disabled={index === last} onClick={() => jump(last)}><Icon name="last" /></button>
                <span className="vz-push" />
                <select aria-label="Playback speed" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
                    {[0.5, 1, 2, 4, 8].map(s => <option key={s} value={s}>{s}×</option>)}
                </select>
            </div>
            <input type="range" aria-label="Execution step" min={0} max={last} value={index} onChange={e => jump(Number(e.target.value))} />
        </div>
        {trace.meta?.truncated && <p className="vz-warning">Recording limit reached. This trace is partial.</p>}
        {trace.stderr && index === last && <pre className="vz-warning">{trace.stderr}</pre>}
        {trace.error && <p role="alert" className="vz-warning">Execution stopped · {trace.error}</p>}
        {panel === 'Memory' ? <MemoryView trace={trace} index={index} jump={jump} />
        : panel === 'Live graph' ? <LiveCalls language={language} code={code} trace={trace} index={index} source={graph} jump={jump} />
        : <><div className="vz-scroller">
            <div className="vz-jumps">
                <button disabled={index === last} onClick={() => {
                    const next = steps.findIndex((s, i) => i > index && s.callStack.length <= step.callStack.length);
                    jump(next < 0 ? last : next);
                }}>Step over</button>
                <button disabled={index === last || step.callStack.length < 2} onClick={() => {
                    const next = steps.findIndex((s, i) => i > index && s.callStack.length < step.callStack.length);
                    jump(next < 0 ? last : next);
                }}>Step out</button>
                <span>Click a source line to revisit it</span>
            </div>
            <div className="vz-event">
                <small>Line {step.line} · {step.action}</small>
                <strong>{eventTitle}</strong>
                <code>{source?.trim()}</code>
            </div>
            <h3>Call stack <span>{step.callStack.length}</span></h3>
            <div className="vz-stack">
                {step.callStack.map((name, i) => <span key={i}>{name === '<module>' ? 'Program' : name}</span>)}
            </div>
            <h3>Variables <span>{vars.length}</span></h3>
            {vars.length ? <div className="vz-vars">{vars.map(([name, value]) => {
                const changed = sameFrame && value !== prev.variables[name];
                return <div key={name} className={changed ? 'vz-updated' : ''}>
                    <button className="vz-watch" aria-pressed={watch === name} aria-label={'Watch ' + name}
                        onClick={() => setWatch(watch === name ? '' : name)}>{name}</button>
                    <code>{changed && Object.prototype.hasOwnProperty.call(prev.variables, name) && <><del>{String(prev.variables[name])}</del> → </>}{String(value)}</code>
                </div>;
            })}</div> : <p>No local values yet.</p>}
            {watch && <div className="vz-history">
                <h3>History · {watch} <button onClick={() => setWatch('')}>Close</button></h3>
                {changes.length === 0 && <p>No recorded values yet.</p>}
                {changes.map(item => <button key={item.index} onClick={() => jump(item.index)}>
                    <span>#{item.index + 1} · {item.frame}</span><code>{item.value}</code>
                </button>)}
            </div>}
            <h3>Console</h3>
            <pre ref={outputRef} className="vz-output">{output || <span>No output yet</span>}</pre>
        </div>
        <div className="vz-bar vz-bottom"><Icon name="trace" /> {trace.meta?.engine === 'QuickJS' ? 'QuickJS · Assignments shown after update' : compiled ? `${trace.meta?.engine} · Before line · ${trace.meta?.duration_ms} ms` : 'CPython · Locals shown before each line'}</div>
        </>}
        </>}
    </div>;
}
