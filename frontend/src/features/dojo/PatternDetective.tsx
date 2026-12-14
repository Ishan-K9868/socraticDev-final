import { useState } from 'react';
import { GameProps, caseFile } from './arcade';
import { Choices, Listing } from './Board';

export default function PatternDetective({ puzzle: p, locked, finish, hint }: GameProps<'pattern'>) {
    const [pin, setPin] = useState<number>();
    const code = locked ? p.code : caseFile(p.code);
    const found = pin && p.clues.includes(pin);
    const clue = p.clues[0];
    function solve(value: string) {
        const won = value === p.correctAnswer;
        const note = found ? 'Your evidence matches the case.' : 'Look at line ' + clue + ' for a clue.';
        finish({ won, bonus: found ? 20 : 0, message: p.correctAnswer + ' · ' + p.explanation + ' ' + note });
    }
    return (
        <div className="dj-split">
            <Listing
                code={code}
                lang="typescript"
                label="Case file · JS / TS"
                focus={locked && !found ? clue : pin}
                onLine={(n) => setPin(n === pin ? undefined : n)}
                disabled={locked}
            />
            <Choices answer={p.correctAnswer} choices={p.options} hint={hint} locked={locked} onPick={solve}>
                <div className="dj-label">{p.type === 'smell' ? 'Code smell' : 'Design pattern'}</div>
                <h2>{p.question}</h2>
                <p>
                    {locked
                        ? found
                            ? 'Evidence found on line ' + pin + '.'
                            : 'Check the highlighted evidence.'
                        : 'Pin a line that gives it away for 20 bonus XP. Then name the ' +
                          (p.type === 'smell' ? 'code smell.' : 'pattern.')}
                </p>
                {pin && (
                    <blockquote>
                        Line {pin} · {code.split('\n')[pin - 1]}
                    </blockquote>
                )}
            </Choices>
        </div>
    );
}
