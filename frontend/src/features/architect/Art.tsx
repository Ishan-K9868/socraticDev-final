import { colors, purple, gold, green, blue } from './palette';
import type { Kind } from './model';

const lines = {
    back: 'M20 12H4m7-7-7 7 7 7',
    next: 'M4 12h16m-7-7 7 7-7 7',
    close: 'm6 6 12 12M6 18 18 6',
    check: 'm4 12 5 5L20 6',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    pause: 'M8 5v14m8-14v14',
    skip: 'M5 5l10 7-10 7zm14 0v14',
    play: 'M6 4l13 8-13 8z',
    reset: 'M4 11a8 8 0 1 1 2 7M4 4v7h7',
    undo: 'm9 5-6 6 6 6M4 11h10q7 0 7 8',
    fit: 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
    wire: 'M3 4h6v5H3zM15 15h6v5h-6zM9 6h6q3 0 3 3v6',
    book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1zM12 6v14',
    lab: 'M9 3h6M10 3v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6',
    grid: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
    bars: 'M4 19V9m8 10V4m8 15v-6',
    info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM12 16v-4m0-4v.1',
    trash: 'M4 7h16M9 4h6M6 7l1 14h10l1-14M10 11v6m4-6v6',
    bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
    up: 'm6 15 6-6 6 6',
    down: 'm6 9 6 6 6-6',
};
export function Icon({ i, size = 17 }: { i: keyof typeof lines; size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={i === 'play' ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
        >
            <path d={lines[i]} />
        </svg>
    );
}

function Tile({
    x = 0,
    y = 0,
    w = 26,
    h = 9,
    c = purple,
}: {
    x?: number;
    y?: number;
    w?: number;
    h?: number;
    c?: string[];
}) {
    return (
        <g transform={`translate(${x},${y})`} stroke="#23214c" strokeWidth=".85" strokeLinejoin="round">
            <path d={`M0 0l${w} ${-w / 2} ${w} ${w / 2} -${w} ${w / 2}z`} fill={c[0]} />
            <path d={`M0 0l${w} ${w / 2}v${h}L0 ${h}z`} fill={c[1]} />
            <path d={`M${w} ${w / 2}l${w} ${-w / 2}v${h}l-${w} ${w / 2}z`} fill={c[2]} />
        </g>
    );
}
function Device({ kind: k }: { kind: Kind }) {
    const c = colors[k];
    if (k === 'client')
        return (
            <g stroke="#23214c" strokeLinejoin="round">
                <Tile x={4} y={43} w={26} h={3} c={c} />
                <path d="M9 12l5-2 38 18v24l-5 3-38-19z" fill={c[2]} />
                <path d="M9 12l38 18v25L9 36z" fill={c[0]} />
                <path d="M13 18l30 14v16L13 34z" fill="#242951" />
                <path d="M17 23l4 5-4 1m6 3 9 4" stroke="#76ffcc" strokeWidth="2" fill="none" />
            </g>
        );
    if (k === 'db' || k === 'replica')
        return (
            <g>
                {[44, 31, 18].map((y) => (
                    <g key={y} stroke="#222048">
                        <path d={`M10 ${y}v8a22 9 0 0 0 44 0v-8`} fill={c[1]} />
                        <path d={`M36 ${y + 6}v10a18 7 0 0 0 18 -8v-8`} fill={c[2]} stroke="none" />
                        <ellipse cx="32" cy={y} rx="22" ry="9" fill={c[0]} />
                        <circle cx="18" cy={y + 10} r="1.3" fill="white" stroke="none" />
                    </g>
                ))}
            </g>
        );
    if (k === 'app' || k === 'cache' || k === 'files' || k === 'worker')
        return (
            <g>
                {[42, 30, 18].map((y) => (
                    <g key={y}>
                        <Tile x={7} y={y} w={25} h={10} c={c} />
                        <path d={`M12 ${y + 7}l9 4.5`} stroke="#39305e" strokeWidth="2" />
                        <circle cx="27" cy={y + 15} r="1.6" fill="#fff" />
                        {[38, 42, 46, 50].map((x) => (
                            <path key={x} d={`M${x} ${y + 30 - x / 2}v4`} stroke="#2b254e" />
                        ))}
                    </g>
                ))}
                {k === 'cache' && <path d="M33 10l-12 8 9 1-1 5 13-8-9-1z" fill={c[2]} />}
                {k === 'worker' && <ellipse cx="32" cy="18" rx="10" ry="5" fill={c[2]} />}
                {k === 'files' && <path d="M18 18l13-7 15 7-13 7z" fill={c[1]} />}
            </g>
        );
    if (k === 'cdn')
        return (
            <g>
                <Tile x={5} y={40} w={27} h={6} c={c} />
                <circle cx={32} cy={26} r={21} fill={c[1]} stroke="#252451" />
                <g stroke={c[0]} strokeWidth="1.5" fill="none">
                    <ellipse cx={32} cy={26} rx={10} ry={21} />
                    <ellipse cx={32} cy={26} rx={21} ry={9} />
                    <path d="M11 26h42M32 5v42" />
                </g>
            </g>
        );
    return (
        <g>
            <Tile x={4} y={40} w={28} h={6} c={c} />
            {k === 'queue' ? (
                [0, 1, 2, 3].map((i) => (
                    <Tile key={i} x={6 + 10 * i} y={26 + 5 * i} w={10} h={8} c={i % 2 ? green : blue} />
                ))
            ) : k === 'gate' ? (
                <path
                    d="M14 12Q27 14 32 5Q38 14 50 12V26Q50 42 32 52Q14 42 14 26Z"
                    stroke="#322946"
                    fill={c[1]}
                />
            ) : k === 'search' ? (
                <g stroke={c[2]} strokeWidth={6}>
                    <circle cx="28" cy="23" r="15" fill={c[0]} />
                    <path d="M38 34l13 14" />
                </g>
            ) : (
                <>
                    <Tile x={10} y={30} w={10} h={9} c={c} />
                    <Tile x={34} y={30} w={10} h={9} c={c} />
                    <Tile x={22} y={17} w={10} h={9} c={c} />
                </>
            )}
            {k === 'gate' && <path d="M23 26l6 7 12-15" stroke="white" strokeWidth="4" fill="none" />}
        </g>
    );
}
export function Part({ kind, size = 44 }: { kind: Kind; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
            <Device kind={kind} />
        </svg>
    );
}
export function Skyline() {
    const bases: [number, number, number, Kind][] = [
        [80, 178, 0.92, 'client'],
        [255, 116, 1.55, 'app'],
        [433, 188, 1.13, 'db'],
        [266, 248, 0.85, 'lb'],
        [460, 66, 0.65, 'cdn'],
    ];
    return (
        <svg className="ac-sky" viewBox="0 0 560 305" aria-hidden>
            <defs>
                <pattern id="ac-grid" width="62" height="31" patternUnits="userSpaceOnUse">
                    <path d="M0 15.5 31 0 62 15.5 31 31Z" fill="none" stroke="#a597ff" strokeOpacity=".2" />
                </pattern>
                <radialGradient id="ac-glow">
                    <stop stopColor="#8462f9" stopOpacity=".56" />
                    <stop offset="1" stopColor="#644aed" stopOpacity="0" />
                </radialGradient>
            </defs>
            <ellipse cx="276" cy="150" rx="290" ry="169" fill="url(#ac-glow)" />
            <path d="M0 0H560V305H0Z" fill="url(#ac-grid)" />
            {[
                'M80 178 255 90 442 184 460 175 460 66',
                'M80 178 266 271 433 188',
                'M255 116 128 180 266 249 397 183 460 152',
                'M255 116 410 38 460 64',
            ].map((d, i) => (
                <g key={d} fill="none" strokeLinejoin="round">
                    <path d={d} stroke="#1b1a45" strokeWidth="10" />
                    <path d={d} stroke={i % 2 ? '#5cddce' : '#9487ff'} strokeWidth="3" />
                    <path
                        d={d}
                        stroke="#fff"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray="4 57"
                        className="ac-pipe"
                        style={{ animationDelay: -i * 0.45 + 's' }}
                    />
                </g>
            ))}
            {bases.map(([x, y, s, k]) => (
                <g key={k} transform={`translate(${x},${y}) scale(${s})`}>
                    <Tile x={-56} y={9} w={56} h={9} c={['#514597', '#322868', '#201d51']} />
                    <Tile x={-56} y={3} w={56} h={5} c={['#958aff', '#d9d6ff', '#958aff']} />
                    <Tile x={-54} y={0} w={54} h={4} c={['#302958', '#5649a0', '#3a3082']} />
                    <g transform="translate(-43,-65) scale(1.35)">
                        <Device kind={k} />
                    </g>
                    {[-1, 1].map((sign) => (
                        <circle key={sign} cx={sign * 39} cy={2} r={2} fill="#a2ffdf" />
                    ))}
                </g>
            ))}
            {[
                [119, 58],
                [360, 75],
                [493, 238],
                [191, 221],
                [317, 173],
                [379, 260],
                [56, 106],
                [514, 136],
            ].map(([x, y], i) => (
                <g key={x} transform={`translate(${x},${y})`}>
                    <path d="M0 8V26" stroke="#a297f9" strokeDasharray="2 3" />
                    <Tile x={-7} w={7} h={8} c={i % 2 ? gold : green} />
                </g>
            ))}
        </svg>
    );
}
