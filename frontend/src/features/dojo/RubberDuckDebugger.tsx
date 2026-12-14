import { useState } from 'react';
import { GameProps } from './arcade';
import { Listing } from './Board';
import { ask } from './generate';
import { Sprite } from './Art';

export default function RubberDuckDebugger({ puzzle: p, locked, finish, ai }: GameProps<'rubber-duck'>) {
    const [code, write] = useState('');
    const [questions, askQuestions] = useState<string[]>([]);
    const [log, record] = useState<string[]>([]);
    const [reply, respond] = useState('');
    const [busy, setBusy] = useState(false);
    const [local, setLocal] = useState(!ai);
    const step = log.length;
    const sample = code === p.buggyCode;
    async function start() {
        if (ai) {
            setBusy(true);
            try {
                const result = (await ask(
                    'Return JSON {"questions":["...","...","..."]} with three short debugging questions about intent, edge cases and a test for this snippet: ' +
                        JSON.stringify(code)
                )) as { questions: string[] };
                if (
                    Array.isArray(result.questions) &&
                    result.questions.length === 3 &&
                    result.questions.every((q) => typeof q === 'string' && q.trim())
                ) {
                    askQuestions(result.questions);
                    return;
                }
            } catch {
                /* local prompts below */
            } finally {
                setBusy(false);
            }
        }
        setLocal(true);
        askQuestions([
            'Walk me through a normal input. What should come out?',
            sample
                ? p.description + ' Which input would expose this?'
                : 'What happens with an empty, missing or extreme value?',
            'What would you change, and which test would prove it worked?',
        ]);
    }
    return (
        <div className="dj-split">
            {!questions.length ? (
                <section className="dj-panel">
                    <h2>Bring a bug</h2>
                    <p>
                        {ai
                            ? 'Starting sends this snippet to the AI coach. Remove secrets first.'
                            : 'Practice stays in your browser. Paste code or load a broken example.'}
                    </p>
                    <textarea
                        rows={10}
                        aria-label="Code to debug"
                        value={code}
                        placeholder="Paste a snippet…"
                        maxLength={5000}
                        disabled={busy}
                        onChange={(e) => write(e.target.value)}
                        spellCheck={false}
                    />
                    <div className="dj-tools">
                        <button className="dj-btn primary" disabled={!code.trim() || busy} onClick={start}>
                            {busy ? 'Thinking…' : 'Start debugging'}
                        </button>
                        <button className="dj-btn" disabled={busy} onClick={() => write(p.buggyCode)}>
                            Load example
                        </button>
                    </div>
                </section>
            ) : (
                <div>
                    <Listing code={code} lang={p.language} />
                    {locked && sample && (
                        <details open>
                            <summary>Compare the repair</summary>
                            <Listing code={p.correctCode} lang={p.language} />
                        </details>
                    )}
                </div>
            )}
            <section className="dj-panel">
                <div className="dj-duck">
                    <Sprite mode="rubber-duck" />
                    <span className="dj-label">
                        {local ? 'Practice duck' : 'AI duck'} · {step}/3
                    </span>
                </div>
                {!questions.length && <h2>Tell me what went wrong. I’ll ask three questions.</h2>}
                {log.map((line, i) => (
                    <div className="dj-dialog" key={i}>
                        <strong>{questions[i]}</strong>
                        <p>{line}</p>
                    </div>
                ))}
                {questions[step] && (
                    <>
                        <h3>{questions[step]}</h3>
                        <textarea
                            aria-label="Answer the duck"
                            rows={3}
                            value={reply}
                            placeholder="Think aloud in five or more words…"
                            onChange={(e) => respond(e.target.value)}
                            maxLength={1000}
                        />
                        <button
                            className="dj-btn primary"
                            disabled={
                                locked ||
                                new Set(reply.trim().toLowerCase().split(/\s+/)).size < 5 ||
                                log.some((l) => l.toLowerCase() === reply.trim().toLowerCase())
                            }
                            onClick={() => {
                                record([...log, reply.trim()]);
                                respond('');
                                if (step === 2)
                                    finish({
                                        won: true,
                                        message: 'Reflection complete. Use your last answer as a regression test.',
                                    });
                            }}
                        >
                            {step === 2 ? 'Finish debrief' : 'Send answer →'}
                        </button>
                    </>
                )}
            </section>
        </div>
    );
}
