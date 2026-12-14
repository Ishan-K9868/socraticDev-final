export const blocks = {
    client: ['Clients', 0, 0, 0, 'People or devices making requests. Start every route here.'],
    cdn: [
        'CDN',
        12,
        0,
        8,
        'A content delivery network keeps public files near users. Edge hits skip all later blocks, including the long trip to the origin.',
    ],
    gate: [
        'Gateway',
        6,
        0,
        4,
        'Rejects unwanted traffic before it consumes server capacity. Useful only when the brief includes extra traffic.',
    ],
    lb: [
        'Balancer',
        6,
        0,
        4,
        'Sends traffic across all healthy app servers. Without one, clients can reach only the first server.',
    ],
    app: [
        'App server',
        10,
        100,
        14,
        'Runs your code. Each server handles 100 requests per second. A balancer lets you use several at once.',
    ],
    cache: [
        'Cache',
        7,
        0,
        3,
        'Keeps popular results in fast memory. Hits skip storage, but still use the app. Each configured hit rate is a fraction of origin requests.',
    ],
    queue: [
        'Queue',
        5,
        300,
        5,
        'Holds up to 300 jobs per unit. Acknowledges accepted jobs immediately. Workers still have to finish them before the test ends.',
    ],
    worker: [
        'Worker',
        8,
        80,
        12,
        'Takes up to 80 waiting jobs a second per worker and sends them to storage. Too many can flood a slower store.',
    ],
    replica: [
        'Read replica',
        8,
        100,
        12,
        'A copy serving up to 100 reads per second. Writes and excess reads go to the primary. Copies can lag, so avoid them when reads must be current.',
    ],
    shard: [
        'Shard router',
        4,
        0,
        4,
        'Splits records across separate databases by key. Each partition adds a full database to the bill. A hot key can still overload one partition.',
    ],
    db: [
        'Database',
        14,
        140,
        22,
        'Stores structured records. Handles 140 operations per second per partition. A second copy is a standby for failover. It adds no normal throughput.',
    ],
    files: [
        'Object store',
        9,
        200,
        36,
        'Stores whole files like photos or videos. Each unit handles 200 operations per second.',
    ],
    search: [
        'Search index',
        16,
        160,
        18,
        'A lookup structure for text and ranked matches. Each unit handles 160 searches per second.',
    ],
} as const;

export type Kind = keyof typeof blocks;
export type Store = 'db' | 'files' | 'search';
export const kinds = Object.keys(blocks) as Kind[];
export const isEnd = (k: Kind) => k === 'db' || k === 'files' || k === 'search';
export const name = (k: Kind) => blocks[k][0];
export const min = (k: Kind) => (k === 'shard' ? 2 : 1);
export const max = (k: Kind) => (k === 'db' ? 2 : k === 'shard' || blocks[k][2] ? 8 : 1);
export const incidents = {
    none: 'No failures',
    app: 'One app server offline',
    db: 'Primary database offline',
    workers: 'All workers paused',
    cold: 'Cache completely cold',
    edge: 'CDN bypassed',
    zone: 'One app and the primary offline',
};
export type Incident = keyof typeof incidents;
export interface Work {
    traffic: [number, number, number];
    store: Store;
    incident: Incident;
    edge: number; // percentage served by CDN
    cached: number; // percentage of remaining requests served by cache
    reads: number; // eligible replica share of uncached traffic
    noise: number; // additional peak traffic
    async: boolean;
    hot: number; // busiest partition share, minimum
    latency: number;
    budget: number;
}

export const baseline: Work = {
    traffic: [30, 60, 25],
    store: 'db',
    incident: 'none',
    cached: 0,
    edge: 0,
    reads: 0,
    noise: 0,
    async: false,
    hot: 0,
    latency: 120,
    budget: 35,
};
export type Pools = Partial<Record<Kind, number>>;
export interface Design {
    pools: Pools;
    links: [Kind, Kind][];
    positions: Partial<Record<Kind, { x: number; y: number }>>;
}
export interface Lesson {
    id: string;
    title: string;
    brief: string;
    hint: string;
    takeaway: string;
    work: Work;
    starter: Pools;
    example: Pools;
}
export interface Suite {
    title: string;
    topic: string;
    primer: string;
    steps: [string, string, string];
    math: string;
    trap: string;
    check: [string, string, string, number, string];
    lessons: Lesson[];
}
export function chain(pools: Pools): Design {
    const route = kinds.filter((k) => k === 'client' || pools[k]);
    return { pools: { client: 1, ...pools }, links: route.slice(1).map((k, i) => [route[i], k]), positions: {} };
}
export const nodesOf = (d: Design) => kinds.filter((k) => d.pools[k]);
export function price(pools: Pools, k: Kind) {
    return (pools[k] || 0) * blocks[k][1] * (k === 'db' ? pools.shard || 1 : 1);
}
export const bill = (d: Design) => nodesOf(d).reduce((sum, k) => sum + price(d.pools, k), 0);

export function connectionIssue(from: Kind, to: Kind) {
    if (from === to) return 'Choose two different blocks.';
    if (isEnd(from)) return 'Storage is the last stop.';
    if (kinds.indexOf(from) > kinds.indexOf(to))
        return 'Work from clients toward storage. Use Wire route to see the ordering.';
    return '';
}
export function validate(d: Design, w: Work) {
    const { pools: p, links } = d;
    if (!p.client) return 'Begin with Clients.';
    for (const k of kinds) {
        const count = p[k];
        if (count !== undefined && (!Number.isInteger(count) || count < min(k) || count > max(k)))
            return name(k) + ' requires between ' + min(k) + ' and ' + max(k) + ' units.';
    }
    if (!p.app) return 'Add an App server to process requests.';
    if (!p[w.store]) return 'This brief needs a ' + name(w.store) + ' at the end of the route.';
    if (nodesOf(d).filter(isEnd).length > 1) return 'Choose one destination. Remove the extra store.';
    if (p.queue && !p.worker) return 'Add a Worker to empty the Queue.';
    if (p.worker && !p.queue) return 'Workers need a Queue to pull jobs from.';
    if (p.queue && !w.async) return 'This user needs an immediate result. Remove the Queue and Worker.';
    if (p.queue && (p.cache || p.replica)) return 'Queued jobs are writes. Remove the Cache and Read replica.';
    if ((p.shard || p.replica) && !p.db) return 'Read replicas and shard routing require a Database.';
    if (p.replica && !w.reads) return 'These operations need the primary. Remove the Read replica.';
    if (p.cache && !w.cached) return 'No results can be reused here. Remove the Cache.';
    if (p.cdn && !w.edge) return 'No public content to serve. Remove the CDN.';
    if (p.gate && !w.noise) return 'All traffic is legitimate. Remove the Gateway to avoid overhead.';
    if (links.length > nodesOf(d).length - 1) return 'Use one path. Each block represents a pool.';
    for (const [a, b] of chain(p).links) {
        if (!links.some(([x, y]) => x === a && y === b))
            return 'Connect ' + name(a) + ' → ' + name(b) + ' or use Wire route.';
    }
    return '';
}
export const phases = ['Normal', 'Peak', 'Recovery'];
export const ticks = 24;
export type Meter = {
    input: number;
    capacity: number;
    load: number;
    saved: number;
    lost: number;
    offline: boolean;
};
export type Frame = {
    phase: number;
    incoming: number;
    finished: number;
    pending: number;
    dropped: number;
    latency: number;
    meters: Partial<Record<Kind, Meter>>;
    slow: Kind;
};
export type Report = {
    frames: Frame[];
    delivered: number;
    lost: number;
    pending: number;
    total: number;
    latency: number;
    cost: number;
    pass: boolean;
    stars: number;
    advice: string;
    critical: number;
    worst: Kind;
};

// A tick represents one second of fluid traffic. Hits, completed writes, queued jobs
// and dropped requests are mutually exclusive. No browser clock enters the model.
export function simulate(d: Design, w: Work): Report {
    const issue = validate(d, w);
    if (issue) throw new Error(issue);
    const p = d.pools;
    const frames: Frame[] = [];
    const samples: [number, number][] = [];
    let pending = 0,
        total = 0,
        lost = 0;
    for (let t = 0; t < ticks; t++) {
        const phase = Math.floor(t / 8);
        const incident = phase === 1 ? w.incident : 'none';
        const incoming = w.traffic[phase];
        const junk = phase === 1 ? w.noise : 0;
        total += incoming;
        const meters: Frame['meters'] = {};
        let flow = incoming,
            dropped = 0,
            finished = 0,
            latency = 0,
            elapsed = 0;
        let slow: Kind = 'app',
            highest = -1;
        function meter(k: Kind, input: number, capacity = 0, saved = 0, loss = 0, offline = false) {
            const load = capacity > 0 ? input / capacity : offline && input > 0 ? 2 : 0;
            meters[k] = { input, capacity, load, saved, lost: loss, offline };
            if (load > highest && k !== 'client') {
                highest = load;
                slow = k;
            }
        }
        function respond(n: number, ms: number) {
            if (n <= 0) return;
            samples.push([ms, n]);
            latency = Math.max(latency, ms);
        }
        function hit(k: Kind, share: number, offline: boolean, delay: number) {
            const hits = offline ? 0 : Math.floor((flow * share) / 100);
            meter(k, flow, 0, hits, 0, offline);
            if (!offline) elapsed += delay;
            respond(hits, elapsed);
            flow -= hits;
            finished += hits;
        }
        function serve(k: Kind, cap: number, extra = 0) {
            const load = flow + extra;
            const loss = Math.max(0, flow - Math.max(0, cap - extra));
            meter(k, load, cap, 0, loss, cap === 0);
            dropped += loss;
            flow -= loss;
            elapsed += blocks[k][3] + Math.round(30 * Math.min(1, load / Math.max(1, cap)) ** 3);
        }
        meter('client', incoming + junk);
        if (p.cdn) hit('cdn', w.edge, incident === 'edge', 8);
        elapsed += 24; // round trip to the origin
        if (p.gate) {
            meter('gate', flow + junk, 0, junk);
            elapsed += 4;
        }
        if (p.lb) {
            meter('lb', flow + (p.gate ? 0 : junk));
            elapsed += 4;
        }
        const down = incident === 'app' || incident === 'zone';
        serve('app', Math.max(0, (p.lb ? p.app! : 1) - Number(down)) * 100, p.gate ? 0 : junk);
        if (p.cache) hit('cache', w.cached, incident === 'cold', 3);
        if (p.queue) {
            const capacity = p.queue * 300;
            const input = pending + flow;
            const overflow = Math.max(0, input - capacity);
            meter('queue', input, capacity, 0, overflow);
            dropped += overflow;
            respond(flow - overflow, elapsed + 5);
            const throughput = incident === 'workers' ? 0 : p.worker! * 80;
            flow = Math.min(input, capacity, throughput);
            pending = Math.min(capacity, input) - flow;
            meter('worker', pending + flow, throughput, 0, 0, !throughput);
        }
        if (p.replica) {
            const reads = Math.floor((flow * w.reads) / 100);
            const taken = Math.min(reads, p.replica * 100);
            meter('replica', reads, p.replica * 100, taken);
            respond(taken, elapsed + 12);
            flow -= taken;
            finished += taken;
        }
        if (p.shard) {
            meter('shard', flow);
            elapsed += 4;
        }
        const unavailable = p.db === 1 && (incident === 'db' || incident === 'zone');
        const partitions = p.shard || 1;
        const dbCap = Math.floor(140 / Math.max(1 / partitions, w.hot / 100));
        serve(w.store, w.store === 'db' ? (unavailable ? 0 : dbCap) : p[w.store]! * blocks[w.store][2]);
        if (!p.queue) respond(flow, elapsed);
        finished += flow;
        lost += dropped;
        frames.push({ phase, incoming, finished, pending, dropped, latency, meters, slow });
    }
    const delivered = total - lost - pending;
    const count = samples.reduce((n, [, volume]) => n + volume, 0);
    let seen = 0;
    const latency =
        samples.sort(([a], [b]) => a - b).find(([, volume]) => (seen += volume) >= count * 0.95)?.[0] || 0;
    const cost = bill(d);
    const pass = delivered === total && latency <= w.latency && cost <= w.budget;
    const stars =
        Number(delivered === total) + Number(delivered > 0 && latency <= w.latency) + Number(cost <= w.budget);
    const critical = frames.findIndex((f) => f.dropped > 0);
    const index =
        critical >= 0
            ? critical
            : pending
              ? ticks - 1
              : frames.reduce((best, f, i) => (f.latency > frames[best].latency ? i : best), 0);
    const frame = frames[index];
    const worst = nodesOf(d).find((k) => frame.meters[k]?.lost) || (pending ? 'worker' : frame.slow);
    const advice = lost
        ? (
              {
                  app: frame.meters.app?.offline
                      ? 'No reachable server survived. Add a Balancer and keep one extra app server ready.'
                      : !p.lb && p.app! > 1
                        ? 'Only one app is reachable. Place a Balancer before the app pool.'
                        : w.noise && !p.gate
                          ? 'Extra requests are taking server slots. Filter them at a Gateway.'
                          : 'The app is dropping requests. Balance more servers' +
                            (w.edge && !p.cdn ? ' or cut origin traffic with a CDN.' : '.'),
                  queue: 'The queue filled before workers could catch up. Add buffer space or increase drain speed.',
                  db: frame.meters.db?.offline
                      ? 'The primary went offline. Select Database and add a standby copy.'
                      : w.hot
                        ? 'A hot partition limits writes even with more shards. Reduce peak writes with a queue and pace the workers.'
                        : w.cached && !p.cache && w.incident !== 'cold'
                          ? 'Database capacity ran out. Add a Cache to answer repeated lookups.'
                          : w.reads
                            ? 'Too much traffic reached the primary. Increase Read replica capacity or split records across partitions.'
                            : 'Database capacity ran out. A standby adds no throughput. Split records across partitions.',
                  files: 'The object store is saturated. Add capacity or serve public files at the edge.',
                  search: 'The index is overloaded. Add search units or cache repeated queries.',
              } as Partial<Record<Kind, string>>
          )[worst] || 'Inspect the overloaded pool.'
        : pending
          ? pending + ' jobs remained. Increase worker throughput and check storage capacity.'
          : latency > w.latency
            ? 'Responses are too slow. Reduce load on the busiest pool, shorten the route or serve hits closer to clients.'
            : cost > w.budget
              ? 'Over budget by ' +
                (cost - w.budget) +
                ' credits. Remove idle copies or offload work to cheaper pools.'
              : 'Every request finished within the test window. Compare a cheaper design or try a harder workload.';
    return {
        frames,
        delivered,
        lost,
        pending,
        total,
        latency,
        cost,
        pass,
        stars,
        advice,
        critical: index,
        worst,
    };
}
