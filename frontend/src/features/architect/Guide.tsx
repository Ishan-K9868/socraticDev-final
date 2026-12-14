import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { blocks, chain, kinds, name, nodesOf, simulate, type Suite, type Lesson } from './model';
import { course, num } from './course';
import { Trace } from './Trace';
import { Icon, Part } from './Art';

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const element = ref.current!;
        element.showModal();
        return () => element.close();
    }, []);
    return (
        <dialog
            className="ac-dialog"
            ref={ref}
            aria-label={title}
            onCancel={close}
            onClick={(e) => {
                if (e.target === e.currentTarget) close();
            }}
        >
            <div>
                <div className="ac-row ac-modal-head">
                    <h2>{title}</h2>
                    <button aria-label="Close" className="ac-icon" onClick={close}>
                        <Icon i="close" />
                    </button>
                </div>
                <div className="ac-notes">{children}</div>
            </div>
        </dialog>
    );
}

function Handbook() {
    return (
        <>
            <h3>Build your first route</h3>
            <ol>
                <li>
                    Read the brief. Find the largest number of requests arriving in one second. This is the peak
                    in requests per second (rps).
                </li>
                <li>
                    Tap a block in the tray or drag it in. Select a block to see its job. Use + and − to resize a
                    pool of identical machines.
                </li>
                <li>
                    Choose <b>Wire route</b> to join the pools in request order. You can also drag from one port
                    to another. Tap a link to detach it. Arrange restores the layout.
                </li>
                <li>
                    Run the test. Watch which pool fills up or goes offline. Inspect the busiest second. Change
                    one thing and run again.
                </li>
            </ol>
            <h3>How to win</h3>
            <p>
                Earn one star per target. Finish every real request before the end, keep response time within the
                limit and stay on budget. Three stars clear the mission. Any design that meets all three works.
            </p>
            <h3>Read the numbers</h3>
            <p>
                <b>Delivery</b> counts finished work. At second 24, waiting jobs and dropped requests both count
                against you. Extra peak traffic competes for app slots first unless a gateway rejects it. It never
                earns delivery credit.
            </p>
            <p>
                <b>p95</b> is the response time that covers 95 out of every 100 replies, measured in milliseconds.
                A queue replies when it accepts a job. A fast reply can still hide unfinished work.
            </p>
            <p>
                <b>Credits</b> are fictional costs for the whole design, including standby units. Run tests as
                often as you like.
            </p>
            <details>
                <summary>Inside the simulator</summary>
                <p>
                    Each test has three eight-second windows. Traffic is steady in each. Failures and extra
                    requests last the whole middle window. Recovery restores affected services instantly.
                </p>
                <p>
                    One block stands for a pool. The single route represents work moving forward. CDN hits, cached
                    results and replica reads exit early, rounded down to whole requests per second. The queue
                    accepts before workers drain each second. A full queue drops new jobs.
                </p>
                <p>
                    Trips to the origin add 24 ms. Apps and stores add their base time plus up to 30 ms as load
                    rises, using 30 × utilization³ rounded to whole milliseconds. Hits served at the edge take
                    just 8 ms. The timeline shows the slowest reply each second. The final p95 uses all replies.
                </p>
                <p>
                    The busiest partition sets the limit for all database writes. A standby takes over
                    immediately. The model leaves out replication delays, retries and network variation. Use these
                    numbers to compare trade-offs, never to size production systems.
                </p>
            </details>
            <details>
                <summary>Block reference</summary>
                {kinds.map((k) => (
                    <div className="ac-ref" key={k}>
                        <Part kind={k} />
                        <p>
                            <b>
                                {name(k)} · {blocks[k][1]} cr
                            </b>
                            <br />
                            {blocks[k][4]}
                        </p>
                    </div>
                ))}
            </details>
        </>
    );
}
function Solution({ lesson: l }: { lesson: Lesson }) {
    const d = chain(l.example),
        r = simulate(d, l.work);
    return (
        <details>
            <summary>Reveal a worked design</summary>
            <p>Build these pools, then use Wire route. Each number is a unit count.</p>
            <div className="ac-route">
                {nodesOf(d).map((k) => (
                    <span key={k}>
                        <Part kind={k} size={28} />
                        {name(k)} ×{d.pools[k]}
                    </span>
                ))}
            </div>
            <p>
                <b>
                    100% delivered · {r.latency} ms p95 · {r.cost} credits
                </b>
            </p>
            <p>{l.takeaway}</p>
            <Trace index={15} frame={r.frames[15]} design={d} work={l.work} />
        </details>
    );
}
export function Guide({ suite, lesson, close }: { suite?: Suite; lesson?: Lesson; close: () => void }) {
    const [answer, choose] = useState<number>();
    const [manual, show] = useState(!suite);
    const check = suite?.check;
    return (
        <Modal title={suite?.title || 'Field guide'} close={close}>
            {suite && (
                <div className="ac-tabs">
                    <button aria-pressed={!manual} onClick={() => show(false)}>
                        Suite guide
                    </button>
                    <button aria-pressed={manual} onClick={() => show(true)}>
                        How to play
                    </button>
                </div>
            )}
            {manual ? (
                <Handbook />
            ) : (
                suite &&
                check && (
                    <>
                        <h3>{suite.topic}</h3>
                        <p>{suite.primer}</p>
                        <h3>How to approach these missions</h3>
                        <ol>
                            {suite.steps.map((step) => (
                                <li key={step}>{step}</li>
                            ))}
                        </ol>
                        <h3>Work it out</h3>
                        <p>{suite.math}</p>
                        <div className="ac-tip">
                            <b>Watch out</b> · {suite.trap}
                        </div>
                        {lesson && (
                            <>
                                <h3>{lesson.title}</h3>
                                <p>{lesson.hint}</p>
                                <Solution lesson={lesson} />
                            </>
                        )}
                        <h3>Quick check</h3>
                        <p>{check[0]}</p>
                        <div className="ac-choices">
                            {[0, 1].map((n) => (
                                <button
                                    key={n}
                                    className="ac-btn"
                                    aria-pressed={answer === n}
                                    onClick={() => choose(n)}
                                >
                                    {check[n + 1]}
                                </button>
                            ))}
                        </div>
                        {answer !== undefined && (
                            <p role="status">
                                <b>{check[3] === answer ? 'Correct. ' : 'Try again. '}</b>
                                {check[4]}
                            </p>
                        )}
                        {!lesson && (
                            <>
                                <h3>Try it out</h3>
                                {suite.lessons.map((l) => (
                                    <Link className="ac-link" key={l.id} to={'/architect/' + l.id}>
                                        {num(course.indexOf(l))} · {l.title}
                                        <Icon i="next" />
                                    </Link>
                                ))}
                            </>
                        )}
                    </>
                )
            )}
        </Modal>
    );
}
