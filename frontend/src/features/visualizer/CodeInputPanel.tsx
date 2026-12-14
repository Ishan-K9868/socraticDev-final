import { useEffect, useState, useRef } from 'react';
import type { editor } from 'monaco-editor';
import Editor from '../editor/LocalEditor';
import { useStore } from '../../store/useStore';
import { Icon } from './Icon';
import type { LanguageId } from './types';

interface Props {
    language: LanguageId;
    code: string;
    onChange: (code: string) => void;
    line?: number;
    run: () => void;
    onLine: (line: number) => void;
}

export default function CodeInputPanel({ language, code, onChange, line, run, onLine }: Props) {
    const theme = useStore(s => s.theme);
    const [instance, setInstance] = useState<editor.IStandaloneCodeEditor>();
    const [copy, setCopy] = useState('');
    const actions = useRef({ run, onLine });
    actions.current = { run, onLine };
    useEffect(() => {
        if (!instance || !line) return;
        const decoration = instance.createDecorationsCollection([{
            range: { startLineNumber: line, endLineNumber: line, startColumn: 1, endColumn: 1 },
            options: { isWholeLine: true, className: 'vz-highlight', linesDecorationsClassName: 'vz-line' },
        }]);
        instance.revealLineInCenterIfOutsideViewport(line);
        return () => decoration.clear();
    }, [instance, line, language]);
    useEffect(() => {
        if (!copy) return;
        const id = setTimeout(() => setCopy(''), 1800);
        return () => clearTimeout(id);
    }, [copy]);

    return <>
        <div className="vz-editor">
            <Editor
                language={language} value={code} theme={theme === 'dark' ? 'vs-dark' : 'light'}
                onChange={value => onChange(value ?? '')}
                onMount={(editor, monaco) => {
                    setInstance(editor);
                    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => actions.current.run());
                    editor.onMouseDown(event => {
                        if (event.target.position) actions.current.onLine(event.target.position.lineNumber);
                    });
                }}
                options={{
                    ariaLabel: 'Source code', minimap: { enabled: false }, fontSize: 14, lineHeight: 24,
                    padding: { top: 16, bottom: 16 }, lineNumbersMinChars: 3, folding: false,
                    renderLineHighlight: 'none', scrollBeyondLastLine: false, automaticLayout: true,
                    overviewRulerLanes: 0, smoothScrolling: false, tabSize: 4, wordWrap: 'on',
                    scrollbar: { verticalScrollbarSize: 7, alwaysConsumeMouseWheel: false },
                }}
            />
        </div>
        <div className="vz-bar vz-bottom">
            <Icon name="code" /> {code.split('\n').length} lines
            <span className="vz-push" />
            <button onClick={async () => {
                try { await navigator.clipboard.writeText(code); setCopy('Copied'); }
                catch { setCopy('Copy unavailable'); }
            }}><Icon name={copy === 'Copied' ? 'check' : 'copy'} />{copy || 'Copy code'}</button>
        </div>
    </>;
}
