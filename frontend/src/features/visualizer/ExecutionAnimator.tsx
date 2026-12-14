import { buildFlow } from './flow';
import { FlowView, VariableValue } from './FlowView';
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
    const flow = useMemo(() => buildFlow(trace, code), [trace, code]);
    const moment = flow[index];
    const outputRef = useRef<HTMLPreElement>(null);
    const output = index === last ? trace.finalOutput : steps.slice(0, index + 1).map(s => s.output).join('');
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
            return [{ index: i, value: String(event.variables[watch]), frame: flow[i].frames.slice(-1)[0].label }];
        }).reverse();
    }, [steps, index, watch, flow]);
    const compiled = language === 'java' || language === 'cpp';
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
        const id = setTimeout(() => seek(index + 1), 1500 / speed);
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
            <FlowView moment={moment} step={step} index={index} speed={speed} jump={jump}>
            <h3>Variables <span>{vars.length}</span></h3>
            {vars.length ? <div className="vz-vars">{vars.map(([name]) => {
                const changed = moment.changes.some(c => c.name === name || c.name.startsWith(name + '[') || c.name.startsWith(name + '.'));
                return <div key={name} className={changed ? 'vz-updated' : ''}>
                    <button className="vz-watch" aria-pressed={watch === name} aria-label={'Watch ' + name}
                        onClick={() => setWatch(watch === name ? '' : name)}>{name}</button>
                    <VariableValue name={name} step={step} previous={moment.previous} />
                </div>;
            })}</div> : <p>No local values yet.</p>}
            </FlowView>
            {watch && <div className="vz-history">
                <h3>History · {watch} <button onClick={() => setWatch('')}>Close</button></h3>
                {changes.length === 0 && <p>No recorded values yet.</p>}
                {changes.map(item => <button key={item.index} onClick={() => jump(item.index)}>
                    <span>#{item.index + 1} · {item.frame}</span><code>{item.value}</code>
                </button>)}
            </div>}
        </div>
        <div className="vz-console">
            <h3>Console {index === last && !trace.error && !trace.meta?.truncated && '· Final output'}</h3>
            <pre ref={outputRef} aria-label="Console output" className={'vz-output' + (step.output ? ' vz-printed' : '')}>
                {output || <span>{index === last && !trace.error && !trace.meta?.truncated ? 'No output' : 'No output yet'}</span>}
            </pre>
        </div>
        <div className="vz-bar vz-bottom"><Icon name="trace" /> {trace.meta?.engine === 'QuickJS' ? 'QuickJS · Assignments shown after update' : compiled ? `${trace.meta?.engine} · ${trace.meta?.duration_ms} ms` : 'CPython · Line and function events'}</div>
        </>}
        </>}
    </div>;
}
