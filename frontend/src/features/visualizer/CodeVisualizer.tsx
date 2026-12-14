import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ThemeToggle from '../../components/ThemeToggle';
import CallGraphView from './CallGraphView';
import ExecutionAnimator from './ExecutionAnimator';
import CodeInputPanel from './CodeInputPanel';
import { Icon } from './Icon';
import { examples, structures } from './examples';
import { useCodeAnalysis } from './useCodeAnalysis';
import { SUPPORTED_VISUALIZER_LANGUAGES as languages, type AnalysisMode, type LanguageId } from './types';
import './visualizer.css';

export default function CodeVisualizer() {
    const [params] = useSearchParams();
    const practice = params.get('practice') === 'predict';
    const [language, setLanguage] = useState<LanguageId>(practice ? 'javascript' : 'python');
    const [drafts, setDrafts] = useState(examples);
    const [mode, setMode] = useState<AnalysisMode>(practice ? 'execution' : 'graph');
    const [inputs, setInputs] = useState<Partial<Record<LanguageId, string>>>({});
    const [inputOpen, setInputOpen] = useState(false);
    const [playback, setPlayback] = useState(true);
    const compiled = language === 'java' || language === 'cpp';
    const stdin = inputs[language] ?? '';
    const direct = compiled && !playback && !practice;
    const [index, seek] = useState(0);
    const [quizLine, highlight] = useState<number>();
    const [visit, setVisit] = useState(0);
    const [selection, setSelection] = useState<{ id?: string; line?: number }>({});
    const [full, setFull] = useState(false);
    const { isAnalyzing, callGraph, executionTrace, error, analyze, reset } = useCodeAnalysis();
    const code = drafts[language];
    const config = languages.find(lang => lang.id === language)!;
    const mapping = mode === 'graph';
    const diagnostic = compiled && !mapping ? error.match(/(?:main\.cpp|Snippet\.java):(\d+):/) : null;
    const line = mapping ? selection.line : diagnostic ? Number(diagnostic[1]) : quizLine ?? executionTrace?.steps[index]?.line;
    const canRun = Boolean(config.runtime || mapping);

    useEffect(() => { if (!practice) void analyze('graph', 'python', examples.python); }, [analyze, practice]);

    function changeCode(text: string) {
        reset();
        setDrafts(prev => ({ ...prev, [language]: text }));
        setSelection({});
        seek(0);
    }
    function changeLanguage(next: LanguageId) {
        reset();
        setLanguage(next);
        setSelection({});
        seek(0);
        const nextMode = languages.find(lang => lang.id === next)?.runtime ? mode : 'graph';
        setMode(nextMode);
        if (nextMode === 'graph' && drafts[next].trim()) void analyze('graph', next, drafts[next]);
    }
    function run() {
        if (isAnalyzing || !canRun) return;
        setSelection({});
        seek(0);
        void analyze(mode, language, code, stdin, !direct);
    }
    function load(sample: string, withInput = false) {
        if (sample !== code && code !== examples[language] && code.trim() && !window.confirm('Replace the current snippet with this example?')) return;
        if (withInput) {
            if (!stdin) setInputs(prev => ({ ...prev, [language]: '6\n3 1 3 4 3 1\n' }));
            setInputOpen(true);
        }
        changeCode(sample);
        if (mapping) void analyze('graph', language, sample);
    }
    const action = mapping ? 'Map code' : practice ? 'Start quiz' : direct ? 'Run program' : 'Run trace';

    return <main className="vz" data-cursor="hidden" data-full={full}>
        <header>
            <Link to="/app" aria-label="Back to dashboard"><Icon name="back" /></Link>
            <h1>Code Visualizer</h1>
            <nav aria-label="Analysis mode">
                {(['graph', 'execution'] as const).map(view => <button key={view} aria-pressed={mode === view}
                    onClick={() => {
                        if (view === mode) return;
                        reset(false);
                        setMode(view);
                        if (view === 'graph' && !callGraph && code.trim()) void analyze(view, language, code);
                    }}>
                    <Icon name={view === 'graph' ? 'graph' : 'trace'} />{view === 'graph' ? 'Call graph' : 'Execution trace'}
                </button>)}
            </nav>
            <div className="vz-end"><Link to="/dojo">The Dojo <Icon name="arrow" /></Link><ThemeToggle /></div>
        </header>
        <div className="vz-panes">
            <section className="vz-source" aria-label="Editor">
                <div className="vz-bar vz-toolbar">
                    <select aria-label="Language" value={language} onChange={e => changeLanguage(e.target.value as LanguageId)}>
                        {languages.map(lang => <option value={lang.id} key={lang.id}>{lang.name}</option>)}
                    </select>
                    <select aria-label="Load example" value="" onChange={e => {
                        if (e.target.value === 'checkout') load(examples[language]);
                        if (e.target.value === 'blank') load('');
                        if (["recursion", "sort", "list", "tree", "frequency"].includes(e.target.value)) load(structures(language, e.target.value), e.target.value === 'frequency');
                    }}>
                        <option disabled value="">Examples</option>
                        <option value="checkout">Cart checkout</option>
                        {config.runtime && <option value="recursion">Recursion</option>}
                        {config.runtime && <option value="sort">Insertion sort</option>}
                        {config.runtime && <><option value="list">Linked list</option><option value="tree">Binary tree</option></>}
                        {compiled && <option value="frequency">Frequency map · stdin</option>}
                        <option value="blank">Blank file</option>
                    </select>
                    <span className="vz-push" />
                    <button className="vz-primary" disabled={!isAnalyzing && (!code.trim() || !canRun)}
                        onClick={isAnalyzing ? () => reset(false) : run} title="Ctrl / Cmd + Enter">
                        <Icon name={isAnalyzing ? 'stop' : mapping ? 'graph' : 'play'} />{isAnalyzing ? 'Cancel' : action}
                    </button>
                </div>
                <CodeInputPanel code={code} language={language} onChange={changeCode} line={line} run={run}
                    onLine={number => {
                        if (!mapping && executionTrace) {
                            const visits = executionTrace.steps.flatMap((s, i) => s.line === number ? [i] : []);
                            if (visits.length) {
                                seek(visits.find(i => i > index) ?? visits[0]);
                                setVisit(v => v + 1);
                            }
                            return;
                        }
                        const node = callGraph?.nodes.find(n => n.line === number && n.id !== 'file');
                        if (node) setSelection({ id: node.id, line: number });
                    }} />
                {compiled && !mapping && <div className="vz-input">
                    <div className="vz-bar">
                        <button aria-expanded={inputOpen} onClick={() => setInputOpen(!inputOpen)}>
                            <Icon name="code" /> Standard input {stdin && <small>· {stdin.length} chars</small>} {inputOpen ? '▾' : '▸'}
                        </button>
                        <span className="vz-push" />
                        {!practice && <label title="Turn off to run without recording debugger steps">
                            <input type="checkbox" checked={playback} onChange={event => {
                                reset();
                                seek(0);
                                setPlayback(event.target.checked);
                            }} /> Record playback
                        </label>}
                    </div>
                    {inputOpen && <textarea aria-label="Standard input" value={stdin} maxLength={32768}
                        placeholder={language === 'cpp' ? 'Input for cin or scanf' : 'Input for Scanner or System.in'}
                        spellCheck={false} onChange={event => {
                            reset();
                            seek(0);
                            setInputs({ ...inputs, [language]: event.target.value });
                        }} />}
                </div>}
            </section>
            <section className="vz-results" aria-label="Visualization">
                <div className="vz-bar vz-toolbar">
                    <Icon name={mapping ? 'graph' : 'trace'} />
                    <h2>{mapping ? 'Call graph' : direct ? 'Program output' : 'Execution trace'}</h2>
                    <span className="vz-push" />
                    <small>{mapping ? 'Local parser' : config.runtime === 'CPython' ? 'Python server' : config.runtime === 'QuickJS' ? 'Local runtime' : config.runtime || 'Graph only'}</small>
                    <button aria-label={full ? 'Show editor' : 'Expand visualization'} onClick={() => setFull(!full)}><Icon name="expand" /></button>
                </div>
                {isAnalyzing || error || !(mapping ? callGraph : executionTrace) ?
                    <div className="vz-empty">
                        <Icon name={mapping ? 'graph' : 'trace'} />
                        {isAnalyzing ? <h2 role="status">{mapping ? 'Mapping calls…' : compiled ? direct ? 'Compiling and running…' : 'Compiling and recording…' : 'Recording execution…'}</h2>
                            : error ? <><h2>{diagnostic ? `Compiler error on line ${line}` : 'Analysis stopped'}</h2><pre role="alert">{error}</pre></>
                            : !canRun ? <><h2>{config.name} supports call graphs</h2>
                                <p>Try Python, JavaScript, TypeScript, Java or C++. Your {config.name} draft stays here when you switch.</p></>
                            : <><h2>{mapping ? 'Map this snippet' : practice ? 'Predict the next value' : direct ? 'Run your program' : 'Step through your program'}</h2>
                                {practice && !mapping && <p>Make predictions about this program, then check them against its actual execution.</p>}
                                <p>{mapping ? 'Parse functions and their connections locally without running code.'
                                    : language === 'python' ? 'Run on the configured Python server. Use a self-contained snippet without secrets.'
                                    : compiled ? `Compile one file on the server with ${config.runtime}. Include ${language === 'java' ? 'public static void main(String[] args)' : 'main()'}. ${direct ? 'Runs without debugger overhead.' : 'Playback pauses at source lines. Turn it off for larger inputs.'} Keep secrets out of code and input.`
                                    : 'Runs locally in QuickJS. Use synchronous code without imports or browser APIs.'}
                                    {language === 'typescript' && ' Types are stripped without type checking.'}</p></>}
                        {!isAnalyzing && canRun && <button className="vz-primary" disabled={!code.trim()} onClick={run}>
                            <Icon name={mapping ? 'graph' : 'play'} />{error ? 'Retry' : action}
                        </button>}
                    </div>
                    : mapping ? <CallGraphView graph={callGraph!} selected={selection.id} select={(id, line) => setSelection({ id, line })} />
                    : direct ? <div className="vz-scroller vz-direct">
                        <h3 role="status">{executionTrace!.error ? 'Execution stopped' : 'Program finished'} · {executionTrace!.meta?.duration_ms} ms</h3>
                        <pre className="vz-output">{executionTrace!.finalOutput || 'No standard output'}</pre>
                        {executionTrace!.meta?.truncated && <p className="vz-warning">Partial output</p>}
                        {executionTrace!.error && <pre role="alert" className="vz-warning">{executionTrace!.error}</pre>}
                        {executionTrace!.stderr && <pre className="vz-warning">{executionTrace!.stderr}</pre>}
                    </div>
                    : <ExecutionAnimator language={language} highlight={highlight} source={callGraph} practice={practice} visit={visit} trace={executionTrace!} index={index} seek={seek} code={code} />}
            </section>
        </div>
    </main>;
}
