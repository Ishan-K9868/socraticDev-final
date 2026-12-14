import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import ThemeToggle from '../../components/ThemeToggle';
import { course, lab, levelOf, levels, num, suites } from './course';
import { type Kind, type Suite } from './model';
import { load, recent } from './progress';
import { Guide } from './Guide';
import { Icon, Part, Skyline } from './Art';
import { tint } from './palette';
import { Studio } from './Studio';
import '@fontsource-variable/space-grotesk';
import './architect.css';

const motifs: Kind[] = [
    'client',
    'db',
    'lb',
    'cache',
    'cdn',
    'queue',
    'replica',
    'shard',
    'app',
    'gate',
    'worker',
    'search',
];
function Catalogue() {
    const [filter, setFilter] = useState('All');
    const [query, setQuery] = useState('');
    const [guide, setGuide] = useState<Suite>();
    const records = useMemo(() => new Map(course.map((l) => [l.id, load(l.id)])), []);
    const done = course.filter((l) => records.get(l.id)?.best).length;
    const last = recent();
    const resume =
        course.find((l) => l.id === last && !records.get(l.id)?.best) ||
        course.find((l) => !records.get(l.id)?.best);
    const visible = suites.filter(
        (s) =>
            (filter === 'All' || filter === levelOf(s)) &&
            [s.title, s.topic, s.primer, ...s.lessons.map((l) => l.title + ' ' + l.brief)]
                .join(' ')
                .toLowerCase()
                .includes(query.trim().toLowerCase())
    );
    return (
        <>
            <header className="ac-row ac-header">
                <Link className="ac-back" to="/learn">
                    <Icon i="back" />
                    Learning Hub
                </Link>
                <div className="ac-group">
                    <Link className="ac-btn" to="/architect/lab">
                        <Icon i="lab" />
                        Free lab
                    </Link>
                    <ThemeToggle />
                </div>
            </header>
            <main className="ac-home">
                <section className="ac-hero">
                    <Skyline />
                    <div>
                        <div className="ac-tag">
                            <Icon i={resume ? 'wire' : 'check'} />
                            {resume ? 'System design course' : 'Course complete'}
                        </div>
                        <h1>The Architect</h1>
                        <p>
                            {resume
                                ? 'Build a system. Send a rush of traffic through it. See what breaks and learn how to fix it.'
                                : 'All 36 systems passed. Take your favorite design into the lab and find the traffic level that breaks it.'}
                        </p>
                        <div className="ac-start">
                            <Link className="ac-btn ac-primary" to={'/architect/' + (resume?.id || 'lab')}>
                                {!resume
                                    ? 'Explore the lab'
                                    : done || records.get(resume.id)
                                      ? 'Resume course'
                                      : 'Start building'}
                                <Icon i="next" />
                            </Link>
                            <div className="ac-progress">
                                <b>
                                    {done} / {course.length}
                                </b>{' '}
                                missions complete
                                <div>
                                    <i style={{ width: (100 * done) / course.length + '%' }} />
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
                <div className="ac-row ac-filter">
                    <div className="ac-tabs">
                        {['All', ...levels].map((level) => (
                            <button key={level} aria-pressed={filter === level} onClick={() => setFilter(level)}>
                                {level === 'All' ? 'All suites' : level}
                            </button>
                        ))}
                    </div>
                    <label>
                        <Icon i="search" />
                        <input
                            type="search"
                            placeholder="Search missions"
                            aria-label="Search missions"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                        />
                    </label>
                </div>
                <section className="ac-cards" aria-label="Problem suites">
                    {visible.map((s) => {
                        const index = suites.indexOf(s);
                        const motif = motifs[index];
                        return (
                            <article className="ac-card" key={s.title}>
                                <div className="ac-row">
                                    <div className="ac-tag">
                                        <span style={{ background: tint(motif) }} />
                                        Suite {num(index)} · {levelOf(s)}
                                    </div>
                                    <button className="ac-link" onClick={() => setGuide(s)}>
                                        <Icon i="book" size={15} />
                                        Guide
                                    </button>
                                </div>
                                <div className="ac-suite">
                                    <Part kind={motif} size={54} />
                                    <div>
                                        <h2>{s.title}</h2>
                                        <p>{s.topic}</p>
                                    </div>
                                </div>
                                {s.lessons.map((l) => {
                                    const record = records.get(l.id);
                                    return (
                                        <Link
                                            key={l.id}
                                            className={
                                                'ac-mission ' +
                                                (record?.best ? 'won' : l === resume ? 'current' : '')
                                            }
                                            to={'/architect/' + l.id}
                                        >
                                            <span>
                                                {record?.best ? (
                                                    <>
                                                        <Icon i="check" size={14} />
                                                        <span className="sr-only">Completed</span>
                                                    </>
                                                ) : (
                                                    num(course.indexOf(l))
                                                )}
                                            </span>
                                            {l.title}
                                            {record?.best ? (
                                                <small>{record.best} cr</small>
                                            ) : record ? (
                                                <small>Draft</small>
                                            ) : (
                                                <Icon i="next" size={15} />
                                            )}
                                        </Link>
                                    );
                                })}
                            </article>
                        );
                    })}
                </section>
                {!visible.length && (
                    <div className="ac-empty">
                        No matching suites.{' '}
                        <button
                            className="ac-link"
                            onClick={() => {
                                setFilter('All');
                                setQuery('');
                            }}
                        >
                            Clear filters
                        </button>
                    </div>
                )}
                <footer>Progress and drafts live in this browser. All traffic and costs are simulated.</footer>
            </main>
            {guide && <Guide suite={guide} close={() => setGuide(undefined)} />}
        </>
    );
}
export default function Architect() {
    const { mission } = useParams();
    const lesson = mission === 'lab' ? lab : course.find((l) => l.id === mission);
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [mission]);
    return (
        <div className="ac" data-cursor="hidden">
            {!mission ? (
                <Catalogue />
            ) : lesson ? (
                <Studio key={lesson.id} lesson={lesson} />
            ) : (
                <Navigate to="/architect" replace />
            )}
        </div>
    );
}
