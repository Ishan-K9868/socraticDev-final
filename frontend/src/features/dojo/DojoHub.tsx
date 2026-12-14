import { Link } from 'react-router-dom';
import ThemeToggle from '../../components/ThemeToggle';
import { SUPPORTED_LANGUAGES } from './constants';
import { Landscape, Sprite } from './Art';
import {
    games,
    modes,
    languageName,
    practiceLanguage,
    localDay,
    dailyRun,
    type Mode,
    type Progress,
} from './arcade';

interface Props {
    start: (mode: Mode | 'daily') => void;
    language: string;
    ai: boolean;
    stats: Progress;
    onLanguage: (language: string) => void;
    onAI: (enabled: boolean) => void;
}

export default function DojoHub({ start, stats, language, onLanguage, ai, onAI }: Props) {
    const day = localDay();
    const trained = modes.filter((m) => stats.categoryProgress[m]).length;
    return (
        <div className="dj-wrap">
            <header className="dj-header">
                <Link to="/learn" className="dj-back">
                    <span>←</span> Learning hub
                </Link>
                <div className="dj-tools">
                    <span className="dj-xp">✦ {stats.totalPoints.toLocaleString()} XP</span>
                    <span className="dj-days">{stats.currentStreak}-day streak</span>
                    <ThemeToggle />
                </div>
            </header>
            <section className="dj-hero">
                <Landscape />
                <div className="dj-hero-copy">
                    <div className="dj-pixel">SocraticDev / Arcade</div>
                    <h1>
                        The Dojo<span>.</span>
                    </h1>
                    <p>Ten coding games. One daily streak.</p>
                    <div className="dj-tools">
                        <button className="dj-btn primary" onClick={() => start('daily')}>
                            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                                <path fill="currentColor" d="M2 1v12l11-6z" />
                            </svg>{' '}
                            {stats.daily === day ? 'Replay daily run' : 'Play daily run'}
                        </button>
                        <Link className="dj-btn" to="/visualizer?practice=predict">Trace predictions →</Link>
                        <span
                            className="dj-daily"
                            title={dailyRun(language, day)
                                .map((s) => games[s.mode][0])
                                .join(' · ')}
                        >
                            {stats.daily === day ? '✓ Cleared today' : '3 rounds · Practice'}
                        </span>
                    </div>
                </div>
            </section>
            <div className="dj-section">
                <h2>
                    Choose a game{' '}
                    <small>
                        {trained}/{modes.length} cleared
                    </small>
                </h2>
                <div className="dj-tools">
                    <div className="dj-toggle" aria-label="Challenge source">
                        <button aria-pressed={!ai} onClick={() => onAI(false)}>
                            Practice
                        </button>
                        <button aria-pressed={ai} onClick={() => onAI(true)}>
                            ✧ AI mode
                        </button>
                    </div>
                    <select
                        aria-label="Preferred language"
                        value={language}
                        onChange={(e) => onLanguage(e.target.value)}
                    >
                        {SUPPORTED_LANGUAGES.map((l) => (
                            <option key={l.id} value={l.id}>
                                {l.name}
                            </option>
                        ))}
                    </select>
                </div>
            </div>
            {ai && (
                <p className="dj-notice">
                    AI creates new puzzles with a practice backup. Test-Driven uses verified tests with AI hints.
                    Duck and story reviews share your input with AI.
                </p>
            )}
            <div className="dj-grid">
                {modes.map((mode, i) => {
                    const [name, description, tag, color] = games[mode];
                    const practice = practiceLanguage(mode, language);
                    const count = stats.categoryProgress[mode];
                    return (
                        <button
                            className="dj-card"
                            title={stats.best[mode] ? 'Best round · ' + stats.best[mode] + ' XP' : name}
                            key={mode}
                            data-game={mode}
                            onClick={() => start(mode)}
                            style={{ '--tint': color } as React.CSSProperties}
                        >
                            <div className="dj-poster">
                                <span className="dj-id">{String(i + 1).padStart(2, '0')}</span>
                                <Sprite mode={mode} />
                                {count > 0 && (
                                    <span className="dj-clear" aria-label="Cleared">
                                        ✓
                                    </span>
                                )}
                            </div>
                            <div className="dj-info">
                                <h3>{name}</h3>
                                <p>{description}</p>
                                <div className="dj-row">
                                    <span>
                                        {count ? count + ' cleared' : tag}
                                        {mode === 'translation'
                                            ? ' · Mixed'
                                            : practice !== language &&
                                                (!ai || mode === 'tdd' || mode === 'pattern')
                                              ? ' · ' + languageName(practice)
                                              : ''}
                                    </span>
                                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                                        <path
                                            stroke="currentColor"
                                            strokeWidth="1.8"
                                            fill="none"
                                            d="M3 13L13 3M4 3h9v9"
                                        />
                                    </svg>
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>
            <footer className="dj-footer">
                <div>
                    <strong>
                        {stats.challengesCompleted} rounds cleared · {stats.longestStreak} day best streak
                    </strong>
                    <p>
                        {stats.badges.length
                            ? stats.badges.join(' · ')
                            : 'Clear any round to earn your first badge.'}
                    </p>
                </div>
                <Link to="/arena">AI Interview Arena →</Link>
            </footer>
        </div>
    );
}
