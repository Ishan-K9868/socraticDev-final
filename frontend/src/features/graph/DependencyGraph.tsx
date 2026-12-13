import { useState, useLayoutEffect, useRef, useMemo } from 'react';
import type { Point, Scene } from './model';
import { tint } from './model';
function bounds(points: Point[], width: number, height: number) {
    const xs = points.map((n) => n.x),
        ys = points.map((n) => n.y);
    const l = Math.min(...xs) - 130,
        r = Math.max(...xs) + 130,
        t = Math.min(...ys) - 70,
        b = Math.max(...ys) + 70;
    const k = Math.min(
        1.2,
        width / (r - l),
        Math.max(1, height - 60) / (b - t),
    );
    return {
        k,
        x: (width - (l + r) * k) / 2,
        y: (height - 42 - (t + b) * k) / 2,
    };
}
export default function DependencyGraph({
    scene,
    selected,
    choose,
}: {
    scene: Scene;
    selected: string;
    choose: (id: string) => void;
}) {
    const ref = useRef<SVGSVGElement>(null);
    const [cam, set] = useState({ x: 0, y: 0, k: 1 });
    const [hover, over] = useState('');
    const pointers = useRef(new Map<number, Point>()),
        moved = useRef(false);
    const nodes = useMemo(
        () => new Map(scene.nodes.map((n) => [n.id, n])),
        [scene],
    );
    const active = hover || selected;
    function fit() {
        const el = ref.current;
        if (el) set(bounds(scene.nodes, el.clientWidth, el.clientHeight));
    }
    function zoom(amount: number, pos?: Point) {
        const el = ref.current!;
        const { x, y } = pos || {
            x: el.clientWidth / 2,
            y: el.clientHeight / 2,
        };
        set((c) => {
            const k = Math.min(3.5, Math.max(0.065, c.k * amount));
            return {
                x: x - ((x - c.x) * k) / c.k,
                y: y - ((y - c.y) * k) / c.k,
                k,
            };
        });
    }
    useLayoutEffect(() => {
        const el = ref.current!;
        const observer = new ResizeObserver(() =>
            set(bounds(scene.nodes, el.clientWidth, el.clientHeight)),
        );
        observer.observe(el);
        const wheel = (e: WheelEvent) => {
            e.preventDefault();
            const rect = el.getBoundingClientRect();
            zoom(Math.exp(-e.deltaY * 0.0015), {
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
            });
        };
        el.addEventListener('wheel', wheel, { passive: false });
        return () => {
            observer.disconnect();
            el.removeEventListener('wheel', wheel);
        };
    }, [scene]);
    const neighbors = new Set([active]);
    if (active)
        for (const e of scene.edges)
            if (e.source === active || e.target === active) {
                neighbors.add(e.target);
                neighbors.add(e.source);
            }
    return (
        <div className="cx-map">
            <svg
                aria-label="Directed dependency map"
                ref={ref}
                onPointerDown={(e) => {
                    moved.current = false;
                    pointers.current.set(e.pointerId, {
                        x: e.clientX,
                        y: e.clientY,
                    });
                    (e.target as Element).setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                    const map = pointers.current,
                        prev = map.get(e.pointerId);
                    if (!prev) return;
                    const x = e.clientX,
                        y = e.clientY,
                        dx = x - prev.x,
                        dy = y - prev.y;
                    if (!moved.current && Math.hypot(dx, dy) < 4) return;
                    moved.current = true;
                    map.set(e.pointerId, { x, y });
                    if (map.size === 1)
                        set((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
                    else {
                        const other = [...map.values()].find(
                            (p) => p !== map.get(e.pointerId),
                        )!;
                        const rect = e.currentTarget.getBoundingClientRect();
                        zoom(
                            Math.hypot(x - other.x, y - other.y) /
                                Math.max(
                                    1,
                                    Math.hypot(
                                        prev.x - other.x,
                                        prev.y - other.y,
                                    ),
                                ),
                            { x: other.x - rect.left, y: other.y - rect.top },
                        );
                    }
                }}
                onPointerUp={(e) => pointers.current.delete(e.pointerId)}
                onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
            >
                <defs>
                    {['#62758d', '#63e0c1', '#ffae75'].map((c, i) => (
                        <marker
                            id={'cxArrow' + i}
                            key={i}
                            viewBox="0 0 10 10"
                            refX="9"
                            refY="5"
                            markerWidth="7"
                            markerHeight="7"
                            orient="auto-start-reverse"
                        >
                            <path d="M0 0L10 5L0 10Z" fill={c} />
                        </marker>
                    ))}
                </defs>
                <g
                    transform={
                        'translate(' +
                        cam.x +
                        ',' +
                        cam.y +
                        ') scale(' +
                        cam.k +
                        ')'
                    }
                >
                    {scene.edges.map((e, i) => {
                        const a = nodes.get(e.source)!,
                            b = nodes.get(e.target)!;
                        const similar = e.type === 'SIMILAR';
                        const kind =
                            e.source === active
                                ? 1
                                : e.target === active
                                  ? 2
                                  : 0;
                        const sx = a.x + 99,
                            ex = b.x - 99;
                        const track = Math.min(a.y, b.y) - 49 - (i % 5) * 3;
                        const d = e.points.length
                            ? 'M' +
                              e.points
                                  .map((p) => [p.x, p.y].join(','))
                                  .join(' L')
                            : a === b
                              ? 'M' +
                                a.x +
                                ' ' +
                                (a.y - 33) +
                                'c-15 -45 66 -45 48 0'
                              : a.y === b.y && ex - sx === 56
                                ? 'M' + sx + ' ' + a.y + ' H' + ex
                                : 'M' +
                                  sx +
                                  ' ' +
                                  a.y +
                                  ' h19 V' +
                                  track +
                                  ' H' +
                                  (ex - 19) +
                                  ' V' +
                                  b.y +
                                  ' H' +
                                  ex;
                        return (
                            <path
                                key={i}
                                d={d}
                                stroke={
                                    similar
                                        ? '#c4a2ff'
                                        : ['#62758d', '#63e0c1', '#ffae75'][
                                              kind
                                          ]
                                }
                                strokeWidth={kind ? 2.6 : 1.6}
                                strokeLinejoin="round"
                                fill="none"
                                opacity={kind ? 1 : active ? 0.16 : 0.7}
                                markerEnd={
                                    similar
                                        ? undefined
                                        : 'url(#cxArrow' + kind + ')'
                                }
                                strokeDasharray={
                                    similar
                                        ? '3 6'
                                        : e.type === 'DEFINES'
                                          ? '5 5'
                                          : undefined
                                }
                            >
                                <title>
                                    {a.label} {similar ? '···' : '→'} {b.label}{' '}
                                    · {e.type}{' '}
                                    {e.line ? 'at line ' + e.line : ''}
                                </title>
                            </path>
                        );
                    })}
                    {scene.nodes.map((n) => {
                        const hot = active === n.id,
                            color = tint(n),
                            small = cam.k < 0.55;
                        const path = n.file_path?.split('/'),
                            sub = n.members
                                ? n.members.length +
                                  (n.members.length === 1 ? ' file' : ' files')
                                : n.type === 'FILE'
                                  ? path.slice(0, -1).join('/') || 'Root'
                                  : n.type.toLowerCase() +
                                    ' · ' +
                                    (path[path.length - 1] || 'package') +
                                    (n.start_line ? ' : ' + n.start_line : '');
                        const display =
                            n.type === 'FOLDER'
                                ? path.slice(-2).join('/')
                                : n.label;
                        const max = small ? 14 : 22;
                        const label =
                            display.length <= max
                                ? display
                                : n.members
                                  ? '…' + display.slice(1 - max)
                                  : display.slice(0, Math.floor(max / 2)) +
                                    '…' +
                                    display.slice(1 - Math.ceil(max / 2));
                        return (
                            <g
                                key={n.id}
                                role="button"
                                aria-label={n.label + ' ' + n.file_path}
                                tabIndex={0}
                                transform={'translate(' + n.x + ' ' + n.y + ')'}
                                opacity={
                                    active && !neighbors.has(n.id) ? 0.52 : 1
                                }
                                onPointerEnter={() => over(n.id)}
                                onPointerLeave={() => over('')}
                                onClick={() => {
                                    if (!moved.current) choose(n.id);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        choose(n.id);
                                    }
                                }}
                            >
                                <title>
                                    {n.label} · {n.file_path}
                                </title>
                                <rect
                                    x="-99"
                                    y="-33"
                                    width="198"
                                    height="66"
                                    rx="12"
                                    fill={hot ? '#253345' : '#182231'}
                                    stroke={hot ? color : '#38485b'}
                                    strokeWidth={hot ? 2.5 : 1.5}
                                />
                                <circle
                                    cx="-81"
                                    cy={small ? 0 : -9}
                                    r="4.5"
                                    fill={color}
                                />
                                <text
                                    x="-68"
                                    y={small ? 6 : -4}
                                    fill="#f0f5fb"
                                    fontSize={small ? 18 : 13}
                                    fontWeight="600"
                                >
                                    {label}
                                </text>
                                {!small && (
                                    <text
                                        x="-68"
                                        y="17"
                                        fill={color}
                                        fontSize="11"
                                    >
                                        {sub.length > 26
                                            ? '…' + sub.slice(-24)
                                            : sub}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </g>
            </svg>
            <div className="cx-tools">
                <button aria-label="Zoom out" onClick={() => zoom(0.8)}>
                    −
                </button>
                <span>{Math.round(cam.k * 100)}%</span>
                <button aria-label="Zoom in" onClick={() => zoom(1.25)}>
                    +
                </button>
                <button onClick={fit}>Fit</button>
            </div>
        </div>
    );
}
