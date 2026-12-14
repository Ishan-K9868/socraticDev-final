import type { Kind } from './model';
export const purple = ['#ded7ff', '#9882ff', '#5744bd'];
export const green = ['#c1ffed', '#58e1c1', '#178477'];
export const gold = ['#ffebbe', '#ffaf66', '#bb603c'];
export const blue = ['#c9ebff', '#6ab4ff', '#3959c7'];
export const pink = ['#ffd6ed', '#ff83b5', '#a74075'];
export const colors: Record<Kind, string[]> = {
    client: blue,
    app: purple,
    db: green,
    gate: pink,
    cache: gold,
    cdn: blue,
    files: gold,
    shard: purple,
    worker: pink,
    lb: blue,
    search: pink,
    queue: green,
    replica: blue,
};
export const tint = (type: Kind) => colors[type][1];
