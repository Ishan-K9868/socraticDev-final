import { useState } from 'react';
import { GameProps, shuffle } from './arcade';
import { calculateELI5ReadabilityScore, detectJargonWords } from './eli5Evaluation';
import { Listing } from './Board';
import { ask } from './generate';

const worlds = ['A toy shop', 'A school picnic', 'A space trip', 'A magic show'];
export default function ELI5Challenge({ puzzle: p, locked, finish, miss, ai }: GameProps<'eli5'>) {
    const [text, write] = useState('');
    const [world, switchWorld] = useState(0);
    const [review, setReview] = useState(false);
    const [checked, setChecked] = useState<number[]>([]);
    const [feedback, setFeedback] = useState('');
    const [answers] = useState(() => shuffle([p.answer, p.misconception]));
    const [choice, pick] = useState('');
    const [busy, setBusy] = useState(false);
    const jargon = detectJargonWords(text, p.forbiddenWords);
    const ease = Math.round(calculateELI5ReadabilityScore(text));
    const words = text.trim().match(/\b[\w']+\b/g) || [];
    const ready = new Set(words.map((w) => w.toLowerCase())).size >= 8 && !jargon.length;
    async function reviewStory() {
        setReview(true);
        if (!ai) return;
        setBusy(true);
        try {
            const result = (await ask(
                'Coach a beginner. Give a short, specific tip on the accuracy of this analogy. Return JSON {"tip":"..."}. Code and story: ' +
                    JSON.stringify([p.code, text])
            )) as { tip: string };
            if (typeof result.tip === 'string') setFeedback(result.tip);
        } catch {
            setFeedback('AI unavailable. Use the checklist to review your story.');
        } finally {
            setBusy(false);
        }
    }
    return (
        <div className="dj-split">
            <div>
                <Listing code={p.code} lang={p.language} />
                <section className="dj-panel dj-trace">
                    <div className="dj-label">Story starter</div>
                    <div className="dj-row">
                        <h2>{worlds[world]}</h2>
                        <button
                            className="dj-link"
                            disabled={locked}
                            onClick={() => switchWorld((world + 1) % worlds.length)}
                        >
                            New idea ↻
                        </button>
                    </div>
                    <p>Imagine explaining this to a five-year-old. What happens first? What changes by the end?</p>
                </section>
            </div>
            <section className="dj-panel">
                <h2>{p.title}</h2>
                <p>{p.description}. Use at least eight different words and avoid jargon.</p>
                <textarea
                    rows={5}
                    aria-label="Your story"
                    placeholder="Imagine you have…"
                    value={text}
                    disabled={locked || busy}
                    maxLength={1600}
                    onChange={(e) => {
                        write(e.target.value);
                        setReview(false);
                        setChecked([]);
                        setFeedback('');
                    }}
                />
                <div className="dj-row">
                    <small>{words.length} words</small>
                    <small>Reading ease · {ease}/100</small>
                </div>
                <div className="dj-meter">
                    <i style={{ width: ease + '%' }} />
                </div>
                {jargon.length > 0 && <p className="dj-danger">Try simpler words for {jargon.join(', ')}.</p>}
                {!review ? (
                    <button className="dj-btn primary" disabled={!ready} onClick={reviewStory}>
                        {ai ? 'Ask AI to review' : 'Review my story'}
                    </button>
                ) : (
                    <>
                        {busy && <p>Reading your story…</p>}
                        {feedback && <blockquote>{feedback}</blockquote>}
                        <h3>Self-check · Did you explain each idea?</h3>
                        <p>Tick the ideas you covered. Edit the story to add missing pieces.</p>
                        {p.keyPoints.map((k, i) => (
                            <label className="dj-check" key={i}>
                                <input
                                    type="checkbox"
                                    checked={checked.includes(i)}
                                    disabled={locked}
                                    onChange={(e) =>
                                        setChecked(
                                            e.target.checked ? [...checked, i] : checked.filter((n) => n !== i)
                                        )
                                    }
                                />
                                {k}
                            </label>
                        ))}
                        <h3>One last question from your listener</h3>
                        <p>{p.question}</p>
                        <div className="dj-tools">
                            {answers.map((a) => (
                                <button
                                    key={a}
                                    className={'dj-btn ' + (choice === a ? (a === p.answer ? 'yes' : 'no') : '')}
                                    disabled={locked || choice === p.answer || choice === a}
                                    onClick={() => {
                                        pick(a);
                                        if (a !== p.answer)
                                            miss('Check the example again and try the other answer.');
                                    }}
                                >
                                    {a}
                                </button>
                            ))}
                        </div>
                        {!locked && (
                            <button
                                className="dj-btn primary"
                                disabled={checked.length !== p.keyPoints.length || busy || choice !== p.answer}
                                onClick={() =>
                                    finish({
                                        won: true,
                                        message:
                                            'Self-review complete. Try telling the story out loud without looking at the code.',
                                    })
                                }
                            >
                                Finish story
                            </button>
                        )}
                    </>
                )}
            </section>
        </div>
    );
}
