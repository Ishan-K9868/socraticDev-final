import type { ChallengeType, DojoStats } from './types';
import { SUPPORTED_LANGUAGES, isLanguageSupportedInPractice } from './constants';
import {
    BIGO_EXAMPLES,
    PARSONS_EXAMPLES,
    ELI5_EXAMPLES,
    SURGERY_EXAMPLES,
    FADED_EXAMPLES,
    MENTAL_EXAMPLES,
    PATTERN_EXAMPLES,
    TRANSLATION_EXAMPLES,
    TDD_EXAMPLES,
} from './examples';

export type Mode = Exclude<ChallengeType, 'council'>;
export const games = {
    faded: ['Fill the Blanks', 'Slot missing pieces into a program.', 'Warm-up', '#76edb3', 3],
    mental: ['Mental Compiler', 'Predict the output, then replay the trace.', 'Logic', '#c0a1ff', 3],
    surgery: ['Code Surgery', 'Hunt broken lines and apply the right patch.', 'Debug', '#ff8978', 3],
    parsons: ['Parsons Problem', 'Stack code in order. Dodge the decoys.', 'Logic', '#75cbff', 3],
    bigo: ['Big O Battle', 'Beat the clock in a complexity sprint.', 'Speed', '#ffba5c', 5],
    pattern: ['Pattern Detective', 'Identify patterns and sniff out code smells.', 'Design', '#99e3ec', 5],
    'rubber-duck': ['Rubber Duck', 'Talk through a bug with a curious duck.', 'Debug', '#ffdc70', 1],
    translation: ['Code Translation', 'Rebuild a snippet in a different style.', 'Fluency', '#8faaff', 1],
    eli5: ['ELI5 Mode', 'Turn tricky code into a simple story.', 'Explain', '#ff9dd4', 1],
    tdd: ['Test-Driven', 'Write Python to beat the hidden tests.', 'Build', '#b6e579', 1],
} as const;
export const modes = Object.keys(games) as Mode[];
export const pairs = Object.keys(TRANSLATION_EXAMPLES);
export const pairLabels = [
    'Python → JavaScript',
    'JavaScript → Python',
    'Python → TypeScript',
    'Callback → Promise',
    'Promise → Async/await',
    'Loop → Map/filter',
    'Imperative → Functional',
];

export function practiceLanguage(mode: Mode, language: string) {
    if (mode === 'pattern') return 'typescript';
    return isLanguageSupportedInPractice(mode, language) ? language : 'python';
}
export const languageName = (id: string) => SUPPORTED_LANGUAGES.find((l) => l.id === id)?.name ?? id;

export function decks(language: string, pair: string) {
    return {
        faded: FADED_EXAMPLES[language],
        mental: MENTAL_EXAMPLES[language],
        surgery: SURGERY_EXAMPLES[language],
        parsons: PARSONS_EXAMPLES[practiceLanguage('parsons', language)],
        bigo: BIGO_EXAMPLES[language],
        pattern: PATTERN_EXAMPLES,
        'rubber-duck': SURGERY_EXAMPLES[language],
        translation: TRANSLATION_EXAMPLES[pair],
        eli5: ELI5_EXAMPLES[language],
        tdd: TDD_EXAMPLES,
    };
}
export type Examples = { [K in Mode]: ReturnType<typeof decks>[K][number] };
export interface Finish {
    won: boolean;
    message: string;
    bonus?: number;
}
export interface GameProps<K extends Mode> {
    puzzle: Examples[K];
    locked: boolean;
    ai: boolean;
    finish: (result: Finish) => void;
    miss: (feedback: string) => void;
    hint: (tip: string) => void;
}

export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}
export function localDay(date = new Date()) {
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}
export interface Stage {
    mode: Mode;
    index: number;
    puzzle?: Examples[Mode];
}
export function dailyRun(language: string, day: number): Stage[] {
    const bank = decks(language, pairs[0]);
    const choices = ['mental', 'surgery', 'faded', 'pattern', 'bigo', 'parsons'] as const;
    let seed = day;
    const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
    return shuffle(choices, random)
        .slice(0, 3)
        .map((mode) => ({
            mode,
            index: Math.floor(random() * bank[mode].length),
        }));
}
export function runFor(mode: Mode, language: string, pair: string, previous?: number): Stage[] {
    const ids = shuffle(decks(language, pair)[mode].map((_, i) => i));
    if (ids.length > 1 && ids[0] === previous) ids.push(ids.shift()!);
    return ids.slice(0, games[mode][4]).map((index) => ({ mode, index }));
}

export type Progress = DojoStats & { lastDay?: number; daily?: number; best: Partial<Record<Mode, number>> };
export function loadProgress(): Progress {
    let data: Partial<Progress> = {};
    try {
        data = JSON.parse(localStorage.getItem('dojo-stats') || '{}') || {};
    } catch {
        /* fresh profile */
    }
    return {
        totalPoints: Number(data.totalPoints) || 0,
        challengesCompleted: Number(data.challengesCompleted) || 0,
        currentStreak: data.lastDay && data.lastDay >= localDay() - 1 ? data.currentStreak || 0 : 0,
        longestStreak: data.longestStreak || 0,
        lastDay: data.lastDay,
        daily: data.daily,
        best: data.best || {},
        badges: Array.isArray(data.badges) ? data.badges.filter((b) => !/^\?+$/.test(b)) : [],
        categoryProgress: {
            ...Object.fromEntries([...modes, 'council'].map((m) => [m, 0])),
            ...data.categoryProgress,
        } as DojoStats['categoryProgress'],
    };
}
export function award(progress: Progress, mode: Mode, points: number, day = localDay()): Progress {
    const streak =
        progress.lastDay === day
            ? progress.currentStreak
            : progress.lastDay === day - 1
              ? progress.currentStreak + 1
              : 1;
    const counts = { ...progress.categoryProgress, [mode]: progress.categoryProgress[mode] + 1 };
    const badges = new Set([...progress.badges, 'First clear']);
    if (streak >= 3) badges.add('Three days strong');
    if (modes.every((m) => counts[m])) badges.add('All-rounder');
    if (progress.totalPoints + points >= 1000) badges.add('1K club');
    return {
        ...progress,
        totalPoints: progress.totalPoints + points,
        challengesCompleted: progress.challengesCompleted + 1,
        categoryProgress: counts,
        currentStreak: streak,
        lastDay: day,
        longestStreak: Math.max(streak, progress.longestStreak),
        badges: [...badges],
        best: { ...progress.best, [mode]: Math.max(progress.best[mode] || 0, points) },
    };
}

// Redact giveaways consistently, retaining important comments such as commented-out dead code.
export function caseFile(code: string) {
    return code.replace(
        /Singleton|Factory|Observer|Strategy|Decorator|Adapter|Command|Builder|Facade|Prototype|Proxy|Mediator|Iterator|DataClass/gi,
        (word) => (word[0] === word[0].toUpperCase() ? 'Component' : 'component')
    );
}
