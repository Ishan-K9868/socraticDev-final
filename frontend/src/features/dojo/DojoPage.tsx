import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useAnalytics } from '../analytics/useAnalytics';
import DojoHub from './DojoHub';
import { Landscape, Sprite } from './Art';
import ParsonsChallenge from './ParsonsChallenge';
import CodeSurgery from './CodeSurgery';
import ELI5Challenge from './ELI5Challenge';
import FadedExamples from './FadedExamples';
import MentalCompiler from './MentalCompiler';
import RubberDuckDebugger from './RubberDuckDebugger';
import CodeTranslation from './CodeTranslation';
import PatternDetective from './PatternDetective';
import BigOBattle from './BigOBattle';
import TDDChallenge from './TDDChallenge';
import StudyTools from './StudyTools';
import { SUPPORTED_LANGUAGES } from './constants';
import { generate } from './generate';
import {
    award,
    dailyRun,
    decks,
    games,
    languageName,
    loadProgress,
    localDay,
    pairs,
    pairLabels,
    practiceLanguage,
    runFor,
    type Mode,
    type Examples,
    type Stage,
    type GameProps,
    type Finish,
} from './arcade';
import './dojo.css';

export { SUPPORTED_LANGUAGES };

interface Result extends Finish {
    points: number;
    stage: Stage;
}
interface Run {
    stages: Stage[];
    history: Result[];
    daily: boolean;
    review: boolean;
    day: number;
    pair: string;
    id: number;
}
const boards = {
    faded: FadedExamples,
    parsons: ParsonsChallenge,
    surgery: CodeSurgery,
    mental: MentalCompiler,
    'rubber-duck': RubberDuckDebugger,
    eli5: ELI5Challenge,
    translation: CodeTranslation,
    pattern: PatternDetective,
    bigo: BigOBattle,
    tdd: TDDChallenge,
};

function revealAnswer(puzzle: Examples[Mode]) {
    if ('solution' in puzzle) return Array.isArray(puzzle.solution) ? puzzle.solution.join('\n') : puzzle.solution;
    if ('correctCode' in puzzle) return puzzle.correctCode;
    if ('fullCode' in puzzle) return puzzle.fullCode;
    if ('correctSolution' in puzzle) return puzzle.correctSolution;
    if ('keyPoints' in puzzle) return puzzle.keyPoints.join(' ') + ' ' + puzzle.question + ' ' + puzzle.answer;
    if ('expectedOutput' in puzzle) return puzzle.expectedOutput;
    return puzzle.explanation;
}

function Round({
    run,
    language,
    ai,
    next,
    leave,
    onResult,
    changePair,
}: {
    run: Run;
    language: string;
    ai: boolean;
    next: (result: Result) => void;
    leave: () => void;
    onResult: (result: Result, seconds: number) => void;
    changePair: (pair: string) => void;
}) {
    const stage = run.stages[run.history.length];
    const { mode, index } = stage;
    const [name, , tag, tint] = games[mode];
    const [sample] = useState(() => decks(language, run.pair)[mode][index]);
    const custom = !run.review && ai && !['rubber-duck', 'tdd'].includes(mode);
    const [bypass, skipAI] = useState(false);
    const [loading, wait] = useState(custom);
    const [generated, setGenerated] = useState<Examples[Mode] | undefined>(stage.puzzle);
    const [result, setResult] = useState<Result>();
    const [notice, notify] = useState('');
    const [tips, setTips] = useState<string[]>([]);
    const [errors, setErrors] = useState(0);
    const settled = useRef(false);
    const [paused, setPaused] = useState(false);
    const startTime = useRef(Date.now());
    const target = useRef<HTMLDivElement>(null);
    const last = run.history.length === run.stages.length - 1;
    const combo = run.history
        .slice()
        .reverse()
        .findIndex((r) => !r.won);
    const streak = combo < 0 ? run.history.length : combo;
    const points = Math.max(20, 100 - 10 * (tips.length + errors)) + streak * 5;
    const aiLanguage =
        mode === 'pattern'
            ? 'typescript'
            : 'sourceLanguage' in sample
              ? sample.sourceLanguage + ' to ' + sample.targetLanguage
              : language;
    const lang = generated ? aiLanguage : practiceLanguage(mode, language);
    const puzzle = generated || sample;
    useEffect(() => {
        if (!custom || bypass) return;
        let alive = true;
        // Skip the first mount in development StrictMode and ignore stale results.
        const timer = setTimeout(() => {
            generate(mode, aiLanguage, sample)
                .then((value) => {
                    if (alive) setGenerated(value);
                })
                .catch(() => {})
                .finally(() => {
                    if (alive) {
                        startTime.current = Date.now();
                        wait(false);
                    }
                });
        }, 0);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [bypass, custom, aiLanguage, mode, sample]);
    useEffect(() => {
        if (result) target.current?.querySelector('button')?.focus({ preventScroll: true });
        if (result || notice) target.current?.scrollIntoView({ block: 'nearest' });
    }, [result, notice]);

    function finish(outcome: Finish) {
        if (settled.current) return;
        settled.current = true;
        const total = outcome.won ? points + (outcome.bonus || 0) : 0;
        const final = { ...outcome, points: total, stage: { ...stage, puzzle: generated } };
        setResult(final);
        onResult(final, Math.round((Date.now() - startTime.current) / 1000));
    }
    const Game = boards[mode] as React.ComponentType<GameProps<Mode>>;
    const topic =
        'title' in puzzle
            ? puzzle.title
            : 'question' in puzzle
              ? puzzle.question
              : 'sourceLanguage' in puzzle
                ? aiLanguage
                : name;
    const code =
        'code' in puzzle
            ? puzzle.code
            : 'buggyCode' in puzzle
              ? puzzle.buggyCode
              : 'template' in puzzle
                ? puzzle.template
                : 'sourceCode' in puzzle
                  ? puzzle.sourceCode
                  : 'functionSignature' in puzzle
                    ? puzzle.functionSignature
                    : puzzle.solution.join('\n');
    return (
        <div className="dj-wrap dj-run" style={{ '--tint': tint } as CSSProperties}>
            <header className="dj-header">
                <button className="dj-back" onClick={leave}>
                    ← Back to Dojo
                </button>
                <div className="dj-tools">
                    {!result && !loading && (
                        <button className="dj-link" onClick={() => setPaused(true)}>
                            Pause
                        </button>
                    )}
                    <span className="dj-xp">
                        ✦ {run.history.reduce((s, r) => s + r.points, result?.points || 0)} XP
                    </span>
                </div>
            </header>
            {paused && (
                <div
                    className="dj-pause"
                    role="dialog"
                    aria-label="Run paused"
                    aria-modal="true"
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') setPaused(false);
                        if (e.key === 'Tab') e.preventDefault();
                    }}
                >
                    <div className="dj-panel">
                        <Sprite mode={mode} />
                        <h2>Run paused</h2>
                        <p>
                            {name} · Round {run.history.length + 1} of {run.stages.length}
                        </p>
                        <button className="dj-btn primary" autoFocus onClick={() => setPaused(false)}>
                            Resume
                        </button>
                    </div>
                </div>
            )}
            <div className="dj-title">
                <Sprite mode={mode} />
                <div>
                    <div className="dj-label">
                        {run.review ? 'Retry' : run.daily ? 'Daily run' : tag} ·{' '}
                        {generated || (ai && ['rubber-duck', 'tdd'].includes(mode)) ? 'AI mode' : 'Practice'}
                        {mode !== 'translation' && ' · ' + languageName(lang)}
                    </div>
                    <h1>{name}</h1>
                </div>
                <div className="dj-stage">
                    <strong>
                        Round {run.history.length + 1} / {run.stages.length}
                    </strong>
                    <div>
                        {run.stages.map((_, i) => (
                            <i
                                key={i}
                                className={
                                    run.history[i]
                                        ? run.history[i].won
                                            ? 'pass'
                                            : 'fail'
                                        : i === run.history.length
                                          ? 'now'
                                          : ''
                                }
                            />
                        ))}
                    </div>
                </div>
            </div>
            {loading ? (
                <div className="dj-panel dj-wait" role="status">
                    <Sprite mode={mode} />
                    <h2>Preparing an AI challenge…</h2>
                    <button
                        className="dj-btn"
                        onClick={() => {
                            skipAI(true);
                            wait(false);
                        }}
                    >
                        Use practice instead
                    </button>
                </div>
            ) : (
                <>
                    <div className="dj-row dj-meta">
                        {mode === 'translation' ? (
                            <select
                                aria-label="Translation pair"
                                disabled={!!result}
                                value={run.pair}
                                onChange={(e) => changePair(e.target.value)}
                            >
                                {pairs.map((id, i) => (
                                    <option key={id} value={id}>
                                        {pairLabels[i]}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <span>
                                {result ? 'Round review' : points + ' XP available'}
                                {streak > 0 && ' · ' + streak + ' combo'}
                            </span>
                        )}
                        {!result && (
                            <button
                                className="dj-link"
                                onClick={() =>
                                    finish({
                                        won: false,
                                        message: 'Skipped. ' + revealAnswer(puzzle),
                                    })
                                }
                            >
                                Skip &amp; reveal →
                            </button>
                        )}
                    </div>
                    {custom && !bypass && !generated && (
                        <p className="dj-notice">
                            AI unavailable or puzzle invalid. Using a verified practice round.
                        </p>
                    )}
                    <main className="dj-board">
                        <Game
                            puzzle={puzzle}
                            locked={!!result}
                            ai={ai && (!custom || !!generated)}
                            finish={finish}
                            hint={(tip) => {
                                if (settled.current) return;
                                notify(tip);
                                setTips((prev) => (prev.includes(tip) ? prev : [...prev, tip]));
                            }}
                            miss={(msg) => {
                                notify(msg);
                                setErrors((n) => n + 1);
                            }}
                        />
                    </main>
                    <div ref={target} tabIndex={-1} role="status" className="dj-response">
                        {result ? (
                            <section className={'dj-feedback ' + (result.won ? 'yes' : 'no')}>
                                {result.won && (
                                    <div className="dj-sparks" aria-hidden="true">
                                        {Array.from({ length: 12 }, (_, i) => (
                                            <i key={i} style={{ '--angle': i * 30 + 'deg' } as CSSProperties} />
                                        ))}
                                    </div>
                                )}
                                <div>
                                    <h3>
                                        {result.won ? '✓ Round clear · +' + result.points + ' XP' : 'Round review'}
                                    </h3>
                                    <p>{result.message}</p>
                                </div>
                                <button className="dj-btn primary" onClick={() => next(result)}>
                                    {last ? 'See results' : 'Next round'} →
                                </button>
                            </section>
                        ) : (
                            notice && <div className="dj-notice">{notice}</div>
                        )}
                    </div>
                    <StudyTools
                        context={{
                            challengeType: mode,
                            topic,
                            language: lang,
                            code: mode === 'rubber-duck' ? undefined : code,
                            score: result?.points,
                            challengeState: result?.message || name,
                        }}
                    />
                </>
            )}
        </div>
    );
}

export default function DojoPage() {
    const [language, setLanguage] = useState(
        () => SUPPORTED_LANGUAGES.find((l) => l.id === localStorage.getItem('dojo-language'))?.id || 'python'
    );
    const [ai, setAI] = useState(() => localStorage.getItem('dojo-use-ai') === 'true');
    const [stats, setStats] = useState(loadProgress);
    const [run, setRun] = useState<Run | null>(null);
    const { recordChallenge } = useAnalytics();
    const serial = useRef(0);
    const previous = useRef<Partial<Record<Mode, number>>>({});
    useLayoutEffect(() => {
        window.scrollTo(0, 0);
    }, [run]);
    function start(mode: Mode | 'daily', pair = language === 'javascript' ? pairs[1] : pairs[0]) {
        const stages =
            mode === 'daily'
                ? dailyRun(language, localDay())
                : runFor(mode, language, pair, previous.current[mode]);
        setRun({
            stages,
            daily: mode === 'daily',
            history: [],
            pair,
            review: false,
            day: localDay(),
            id: ++serial.current,
        });
    }
    function save(progress: typeof stats) {
        setStats(progress);
        localStorage.setItem('dojo-stats', JSON.stringify(progress));
    }
    function record(result: Result, seconds: number) {
        const mode = result.stage.mode;
        previous.current[mode] = result.stage.index;
        if (result.won) save(award(stats, mode, result.points));
        recordChallenge({ challengeType: mode, score: result.points, durationSec: seconds, skills: [] });
    }
    const leave = () => setRun(null);
    const missed = run?.history.filter((row) => !row.won).map((row) => row.stage) || [];
    return (
        <div className="dojo">
            {!run ? (
                <DojoHub
                    start={start}
                    language={language}
                    ai={ai}
                    stats={stats}
                    onLanguage={(l) => {
                        setLanguage(l);
                        localStorage.setItem('dojo-language', l);
                    }}
                    onAI={(v) => {
                        setAI(v);
                        localStorage.setItem('dojo-use-ai', String(v));
                    }}
                />
            ) : run.history.length < run.stages.length ? (
                <Round
                    key={run.id + '-' + run.history.length}
                    run={run}
                    language={language}
                    ai={ai && !run.daily}
                    leave={leave}
                    onResult={record}
                    changePair={(pair) => start('translation', pair)}
                    next={(result) => {
                        const history = [...run.history, result];
                        if (run.daily && history.length === run.stages.length && history.every((r) => r.won))
                            save({ ...stats, daily: run.day });
                        setRun({ ...run, history });
                    }}
                />
            ) : (
                <div className="dj-wrap dj-summary">
                    <div className="dj-hero">
                        <Landscape />
                        <div className="dj-hero-copy">
                            <div className="dj-pixel">
                                {run.review ? 'Retry complete' : run.daily ? 'Daily run' : 'Run complete'}
                            </div>
                            <h1>
                                {run.history.length - missed.length}/{run.history.length} clear
                            </h1>
                            <p>
                                +{run.history.reduce((n, row) => n + row.points, 0)} XP · {stats.currentStreak} day
                                streak
                            </p>
                        </div>
                    </div>
                    <div className="dj-tools">
                        {!!missed.length && (
                            <button
                                className="dj-btn primary"
                                onClick={() =>
                                    setRun({
                                        ...run,
                                        review: true,
                                        history: [],
                                        stages: missed,
                                        id: ++serial.current,
                                    })
                                }
                            >
                                Retry missed ({missed.length})
                            </button>
                        )}
                        <button
                            className="dj-btn"
                            onClick={() => start(run.daily ? 'daily' : run.stages[0].mode, run.pair)}
                        >
                            Play again
                        </button>
                        <button className="dj-btn" onClick={leave}>
                            Back to Dojo
                        </button>
                    </div>
                    {run.history.map((r, i) => (
                        <details key={i} className="dj-panel">
                            <summary>
                                {r.won ? '✓' : '◇'} {games[r.stage.mode][0]} · Round {i + 1} · {r.points} XP
                            </summary>
                            <p>{r.message}</p>
                        </details>
                    ))}
                </div>
            )}
        </div>
    );
}
