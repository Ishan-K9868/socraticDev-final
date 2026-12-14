const paths = {
    back: 'M20 12H4m7-7-7 7 7 7',
    graph: 'M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4M6 16v-4h12v4',
    trace: 'M2 12h5l3-9 4 18 3-9h5',
    play: 'M6 4v16l13-8z',
    pause: 'M8 5v14M16 5v14',
    next: 'm7 5 8 7-8 7m11-14v14',
    prev: 'm17 5-8 7 8 7M6 5v14',
    first: 'M4 5v14m9-14-8 7 8 7m7-14-8 7 8 7',
    last: 'M20 5v14m-9-14 8 7-8 7M4 5l8 7-8 7',
    stop: 'M5 5h14v14H5z',
    expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
    code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 3l-4 18',
    arrow: 'M4 12h16m-7-7 7 7-7 7',
    copy: 'M8 8h12v13H8zM4 16V3h12',
    check: 'm4 12 5 5L20 6',
};
export function Icon({ name }: { name: keyof typeof paths }) {
    return <svg width="17" height="17" viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'}
        stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={paths[name]} />
    </svg>;
}
