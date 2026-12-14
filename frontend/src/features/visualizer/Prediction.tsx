import { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAnalytics } from '../analytics/useAnalytics';
import type { ExecutionTrace } from './types';

import type { Question } from './questions';

export function Prediction({ rounds, trace, seek, leave, highlight }: {
    highlight: (line?: number) => void; rounds: Question[]; trace: ExecutionTrace; seek: (i: number) => void; leave: () => void;
}) {
    const [round, setRound] = useState(0);
    const [answers, setAnswers] = useState<string[]>([]);
    const [finished, setFinished] = useState(false);
    const started = useRef(Date.now());
    const { recordChallenge } = useAnalytics();
    const q = rounds[round];
    useEffect(() => {
        highlight(q?.line);
        return () => highlight(undefined);
    }, [q, highlight]);
    if (!q) return <div className="vz-empty"><h2>No checkpoints yet</h2>
        <p>Try a complete run with numeric updates or a short console result.</p><button onClick={leave}>Back to playback</button></div>;
    const step = trace.steps[q.before];
    const score = answers.filter((a, i) => a === rounds[i].answer).length;
    const selected = answers[round];
    function next() {
        if (round + 1 === rounds.length) {
            setFinished(true);
            recordChallenge({ challengeType: 'mental', skills: ['Code Tracing'], score: Math.round(score / rounds.length * 100),
                durationSec: Math.round((Date.now() - started.current) / 1000) });
        } else {
            setRound(round + 1);
            seek(rounds[round + 1].before);
        }
    }
    return <div className="vz-scroller vz-predict">
        <small>THE DOJO / PREDICTION PRACTICE</small>
        {finished ? <>
            <h2>{score} of {rounds.length} correct</h2>
            <p>Practice recorded in learning analytics.</p>
            {rounds.map((item, i) => <div className="vz-answer" key={i}>
                <b>{answers[i] === item.answer ? 'Correct' : 'Review'}</b> {item.explanation}
            </div>)}
            <div className="vz-bar"><button className="vz-primary" onClick={leave}>Explore trace</button><Link to="/dojo">Return to Dojo</Link></div>
        </> : <>
            <h3>Checkpoint {round + 1} / {rounds.length} · {score} correct</h3>
            <h2>{q.prompt}</h2>
            <div className="vz-stack">{Object.entries(step.variables).slice(0, 10).map(([k, v]) => <span key={k}>{k} = {String(v)}</span>)}</div>
            <div className="vz-options">{q.choices.map(choice => <button key={choice} disabled={selected !== undefined}
                data-outcome={selected !== undefined ? choice === q.answer ? 'right' : choice === selected ? 'wrong' : '' : ''}
                onClick={() => {
                    setAnswers([...answers, choice]);
                    seek(q.target);
                }}>{choice}</button>)}</div>
            {selected !== undefined && <div className="vz-answer" role="status">
                <b>{selected === q.answer ? 'Correct. ' : 'Try tracing this change. '}</b>{q.explanation}
                <button className="vz-primary" onClick={next}>{round + 1 === rounds.length ? 'See score' : 'Next checkpoint'}</button>
            </div>}
        </>}
    </div>;
}
