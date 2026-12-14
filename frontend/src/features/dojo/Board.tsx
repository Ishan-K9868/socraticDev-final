import { useEffect, useState } from 'react';
import Prism from 'prismjs';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-go';
import 'prismjs/components/prism-rust';
import { languageName, shuffle } from './arcade';

export function Syntax({ line, lang }: { line: string; lang: string }) {
    const grammar = Prism.languages[lang.toLowerCase()] || Prism.languages.javascript;
    return (
        <code>
            {Prism.tokenize(line, grammar).map((part, i) => {
                if (typeof part === 'string') return part;
                function content(t: Prism.Token | string | (Prism.Token | string)[]): string {
                    return typeof t === 'string'
                        ? t
                        : Array.isArray(t)
                          ? t.map(content).join('')
                          : content(t.content);
                }
                return (
                    <span className={'ink-' + part.type} key={i}>
                        {content(part)}
                    </span>
                );
            })}
        </code>
    );
}

export function Listing({
    code,
    lang,
    focus,
    onLine,
    marked = [],
    disabled,
    label,
}: {
    code: string;
    lang: string;
    focus?: number;
    onLine?: (n: number) => void;
    marked?: number[];
    disabled?: boolean;
    label?: string;
}) {
    return (
        <div className="dj-code">
            <div className="dj-file">
                <span>〈/〉 {label || languageName(lang)}</span>
                <i>● ● ●</i>
            </div>
            <div data-lenis-prevent className="dj-scroll" tabIndex={0}>
                {code.split('\n').map((line, i) => {
                    const n = i + 1;
                    const done = marked.includes(n);
                    const bits = (
                        <>
                            <small>{done ? '✓' : n}</small>
                            <Syntax line={line} lang={lang} />
                        </>
                    );
                    const cls = 'dj-line' + (focus === n ? ' focus' : '') + (done ? ' fixed-line' : '');
                    return onLine ? (
                        <button
                            key={n}
                            className={cls}
                            disabled={disabled || done || !line.trim()}
                            onClick={() => onLine(n)}
                        >
                            {bits}
                        </button>
                    ) : (
                        <div key={n} className={cls}>
                            {bits}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export function Choices({
    choices,
    answer,
    onPick,
    locked,
    hint,
    children,
}: {
    choices: string[];
    answer: string;
    onPick: (v: string) => void;
    locked: boolean;
    hint?: (message: string) => void;
    children?: React.ReactNode;
}) {
    const [items] = useState(() => shuffle([...new Set([...choices, answer])]));
    const [picked, setPicked] = useState<string>();
    const [removed, setRemoved] = useState<string[]>([]);
    function pick(value: string) {
        if (locked || removed.includes(value)) return;
        setPicked(value);
        onPick(value);
    }
    useEffect(() => {
        const key = (event: KeyboardEvent) => {
            if (
                event.repeat ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                document.querySelector('[role="dialog"], .dj-popups .fixed') ||
                (event.target as HTMLElement)?.closest('input, textarea, select, [contenteditable]')
            )
                return;
            const value = items[Number(event.key) - 1];
            if (value) pick(value);
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    });
    return (
        <section className="dj-panel">
            {children}
            <div className="dj-choices">
                {items.map((item, i) => (
                    <button
                        key={item}
                        onClick={() => pick(item)}
                        disabled={locked || removed.includes(item)}
                        className={
                            removed.includes(item)
                                ? 'removed'
                                : locked && answer === item
                                  ? 'yes'
                                  : picked === item
                                    ? 'no'
                                    : ''
                        }
                    >
                        <kbd>{locked && item === answer ? '✓' : i + 1}</kbd>
                        {item}
                    </button>
                ))}
            </div>
            {hint && !locked && items.length > 2 && (
                <button
                    className="dj-link"
                    disabled={!!removed.length}
                    onClick={() => {
                        setRemoved(items.filter((i) => i !== answer).slice(0, items.length - 2));
                        hint('Two choices left. Which one fits the code?');
                    }}
                >
                    50/50 · −10 XP
                </button>
            )}
        </section>
    );
}
