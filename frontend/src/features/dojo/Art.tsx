import { useEffect, useRef } from 'react';
import type { Mode } from './arcade';

// Original 16px sprites. A small shared palette keeps the collection cohesive.
const palette: Record<string, string> = {
    k: '#19172e',
    s: '#494474',
    p: '#9282dc',
    v: '#cab5ff',
    w: '#fffbdf',
    b: '#5cbbfc',
    a: '#a5edff',
    r: '#e14959',
    o: '#ff8747',
    y: '#ffcf53',
    g: '#59de9f',
    t: '#228890',
    h: '#ff9fbf',
    d: '#b26949',
};
const icons: Record<Mode, string> = {
    faded: `
......kkk
.....kwggk
.....kggtk
..kkkkggtkkkkk
.kwggggggggggtk
.kgggggggggggtk
.kgggggggggkkkk
.kkkggggggk
...kggggggk
.kkkgggggggkkkk
.kggggttgggggtk
.kgggtkkkggggtk
.ktttk...kttttk
..kkk.....kkkk`,
    mental: `
...kkkkkkkkkk
..kvvvvvvvvvpk
..kvkkkkkkkkpk
..kvksssssskkk
..kvkagkagkskk
..kvkggkggkskk
..kvksssssskkk
..kvkkkkkkkkpk
..kvvvvvvvvvpk
..kvvkvvvvrvpk
..kvkkkvvrvvpk
..kvvkvvvvsspk
..kvvvvvvssspk
..kpppppppppk
...kkkkkkkkk`,
    surgery: `
....kk....kk
....krk..krk
.....kkkkkk
....khrrrork
..kkkrkkrrkkk
...krrrrrrrk
..kkkrrrrrkkk
.kkrkkkkkkkrkk
..krrrkwkrrrk
.kkrrkwwwkrrkk
k.krrrkwkrrrk.k
..kkrrrkrorkk
.k.krrrrrrrk.k
k...kkrrrkk...k
......kkk`,
    parsons: `
.......kk
.....kkwak k
...kkwaaabbkk
.kkwaaaabbbbbkk
kaaaaaabbbbbbbk
ktkkabbbbbbbkktk
kbbtkkbbbbkktbbk
.kkbbtkkkktbbkk
kbbkkbbttbbkkbbk
kttbbkkkkkkbbttk
.kkttbbbbbbttkk
kbbkkttttttkkbbk
kttbbkkkkkkbbttk
.kkttbbbbbbttkk
...kkttttttkk
.....kkkkkk`.replace(' ', ''),
    bigo: `
........kk
.......kwok
......kwyok
.....kwyyok
....kwyyok
...kwyyyokkkk
..kwyyyyyyyok
.kwwyyyyyyok
.krrroooyok
..kkkkoyok
.....kyok
....kyok
...kyok
..kok
..kk`,
    pattern: `
.....kkkkkk
...kkwwwwwskk
..kwaaaaaabssk
..kwaawabbabsk
.kwaawabbkkabsk
.kwawabbkkkabsk
.kwabbbkkkbabsk
.kwsbbbbbbbaask
..kwsabbbbaask
..kkwsaaaaaskk
.kookksssskk
koyorkkkkk
kyork
kork
.kk`,
    'rubber-duck': `
.......kkkkk
......kwyyyyk
.....kwyyyyyyk
.....kyyyykkyk
.....kyyyykkykkk
.....kyyyyyooook
.k...koyyyyyook
kykkkkyyyyyykk
kyyyyyyyyyyyyk
koywwyyyyyyyyk
koyyyyyoyyyyyk
.koyyyoyyyyyok
..kooyyyyyook
...kkoooookk
.....kkkkk`,
    translation: `
...kk
...kak
...kaak
kkkkaakk
kaaaaaabk
kbbbbbbbk
kkkkbkkk....kk
...kk......kvk
..........kvvk
.........kkvvkkk
........kvvvvvvk
........kppppppk
.........kkppkkk
..........kpk
...........k`,
    eli5: `
....kkkkkkkk
..kkwwwwwwwhkk
.kwwwwwwwwwwwhk
kwwwwwwwwwwwwwhk
kwwwkkwwwwkkwwhk
kwwwkkwwwwkkwwhk
kwHHwwwwwwwwHHhk
kwwwwkwwwwkwwwhk
.kwwwwkkkkwwwhk
.kwwwwwwwwwwhhk
..kkwwwwhhhhkk
....kwwhkkkk
...kwhhk
...khkk
...kk`.toLowerCase(),
    tdd: `
....kkkkkkkk
....kwaaaaak
....ksaaaask
.....kawwak
.....kawwak
.....kawwak
....kawwwwak
....kawwwgak
...kagwggggak
..kagggggwggak
..kagwggggggak
.kagggggwgggtak
.kagggggggggtak
.kattttttttttak
..kkkkkkkkkkkk`,
};

export function Sprite({ mode }: { mode: Mode }) {
    return (
        <svg className="dj-sprite" viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
            {icons[mode]
                .trim()
                .split('\n')
                .map((row, y) =>
                    [...row].map(
                        (c, x) => palette[c] && <rect x={x} y={y} width="1" height="1" fill={palette[c]} key={x} />
                    )
                )}
        </svg>
    );
}

// Paint at native pixel resolution, once. No external artwork or per-frame canvas loop.
function paint(ctx: CanvasRenderingContext2D) {
    let seed = 27;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const ink = '#191932',
        dark = '#111326';
    const box = (x: number, y: number, w: number, h: number, color: string) => {
        ctx.fillStyle = color;
        ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h));
    };
    function disk(x: number, y: number, r: number, color: string) {
        for (let i = -r; i <= r; i++) {
            const half = Math.round(Math.sqrt(r * r - i * i));
            box(x - half, y + i, 2 * half + 1, 1, color);
        }
    }
    const sky = ctx.createLinearGradient(0, 0, 0, 96);
    ['#393265', '#9d5785', '#fb7b73', '#ffb579', '#ffdf9b'].forEach((c, i) => sky.addColorStop(i / 4, c));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 480, 124);
    disk(335, 54, 32, '#ffb77b');
    disk(335, 54, 30, '#ffe29b');
    disk(335, 54, 28, '#fff0ba');
    for (let i = 0; i < 65; i++) {
        const x = random() * 480,
            y = random() * 68;
        if (y < 22) box(x, y, 1, 1, '#fdb4a9');
        else {
            const color = y > 47 ? '#ffac7d' : '#ce6886';
            box(x, y, random() * 38 + 4, 1, color);
            box(x + 6, y - 1, random() * 14, 1, color);
        }
    }
    function pine(x: number, y: number, size: number, c: string) {
        box(x, y - size, 1, size, c);
        for (let n = 1; n < size - 1; n++) {
            const w = Math.floor((n / 4) * (0.5 + random() * 0.6));
            box(x - w, y - size + n, w * 2 + 1, 1, c);
        }
    }
    ['#ca6880', '#99547a', '#614579', '#383460', '#242347'].forEach((color, layer) => {
        let noise = 0;
        for (let x = 0; x < 480; x++) {
            noise = noise * 0.96 + random() * 1.6 - 0.8;
            const h =
                60 +
                layer * 10 +
                noise +
                Math.sin(x * 0.05 + layer) * 6 +
                Math.cos((x - 330) / 29) * 13 +
                Math.sin(x * 0.14) * 2;
            box(x, h, 1, 124 - h, color);
            if (layer > 1 && random() < 0.33) pine(x, h + 2, 4 + random() * layer * 3, color);
        }
    });
    // Ridge and illuminated three-storey temple.
    for (let x = 326; x < 480; x++) {
        const y = 85 + Math.max(0, 375 - x) * 0.72 + Math.sin(x / 6) * 2 + random() * 3;
        box(x, y, 1, 124 - y, ink);
        if (random() < 0.26 && (x < 371 || x > 409)) pine(x, y + 4, 9 + random() * 23, ink);
    }
    const cx = 390;
    box(cx, 10, 1, 27, ink);
    for (let i = 0; i < 4; i++) box(cx - 1, 14 + i * 3, 3, 2, ink);
    for (let j = 0; j < 3; j++) {
        const y = 24 + j * 18,
            w = 20 + j * 4;
        box(cx - w + 8, y + 12, w * 2 - 16, 20, ink);
        for (let x = 11 - w; x < w - 9; x += 5) {
            box(cx + x, y + 16, 3, 6, '#ff8c59');
            box(cx + x, y + 17, 2, 4, '#ffde81');
        }
        for (let x = -w; x <= w; x++) {
            const r = Math.abs(x) / w;
            const h = Math.round(13 * (1 - (1 - r) ** 2) - 3 * r ** 8);
            box(cx + x, y + h, 1, 15 - h, ink);
            box(cx + x, y + h, 1, 1, '#47294d');
            box(cx + x, y + 14 - Math.round(r ** 5 * 2), 1, 1, '#a54856');
        }
        for (const x of [cx - w + 4, cx + w - 4]) {
            box(x, y + 14, 1, 6, ink);
            box(x - 1, y + 16, 3, 4, '#ff6344');
            box(x, y + 17, 1, 2, '#ffed92');
        }
    }
    for (let i = 0; i < 11; i++) box(cx - 12 - i, 90 + 3 * i, 24 + 2 * i, 1, '#4a3556');
    // Torii, foreground trees, overhanging cherry branch.
    for (const x of [278, 306]) {
        box(x, 61, 4, 45, ink);
        box(x, 64, 1, 32, '#aa4758');
    }
    box(273, 70, 42, 3, ink);
    box(292, 63, 4, 8, ink);
    for (let x = -25; x <= 25; x++) {
        const y = 60 - Math.floor((x / 25) ** 4 * 4);
        box(294 + x, y, 1, 5, ink);
        box(294 + x, y + 4, 1, 1, '#cc5654');
    }
    for (let x = 0; x < 480; x++) {
        const h = 102 + 10 * Math.sin((x - 300) / 28) + Math.sin(x / 9) * 3 + random() * 2;
        if (x < 375 || x > 410) box(x, h, 1, 124 - h, dark);
        if ((x < 265 || x > 423) && random() < 0.2) pine(x, h + 5, 10 + random() * 38, dark);
    }
    for (let i = 0; i < 65; i++) {
        box(479 - i, 38 - i / 2, 5, 5, ink);
        box(475 - i / 4, 35 + i, 11, 4, ink);
    }
    for (let i = 0; i < 110; i++) {
        const x = 404 + random() * 86,
            y = random() * 24 + (x - 425) * 0.44 - 12;
        disk(x, y, 2 + Math.floor(random() * 7), ['#572148', '#9c3557', '#e44f67', '#ff8080'][i % 4]);
    }
    for (let i = 0; i < 42; i++) box(258 + random() * 213, random() * 120, 2, 1, '#ffb09b');
}

export function Landscape() {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const ctx = ref.current?.getContext('2d');
        if (ctx) paint(ctx);
    }, []);
    return (
        <div className="dj-art" aria-hidden="true">
            <canvas ref={ref} width={480} height={124} />
            {Array.from({ length: 12 }, (_, i) => (
                <i key={i} style={{ left: 50 + i * 4 + '%', animationDelay: -i * 1.7 + 's' }} />
            ))}
        </div>
    );
}
