import { Part } from './Art';
import { incidents, name, nodesOf, phases, type Design, type Frame, type Kind, type Work } from './model';

function explain(k: Kind, f: Frame, d: Design, w: Work) {
    const m = f.meters[k]!;
    const junk = f.phase === 1 ? w.noise : 0;
    const extra = d.pools.gate ? 0 : junk;
    const incident = f.phase === 1 ? w.incident : 'none';
    switch (k) {
        case 'client':
            return f.incoming + ' real requests arrive' + (junk ? ' alongside ' + junk + ' unwanted ones.' : '.');
        case 'cdn':
        case 'cache':
            return (
                (m.offline ? 'Bypassed. ' : '') +
                m.saved +
                ' of ' +
                m.input +
                ' finish here. ' +
                (m.input - m.saved) +
                ' continue.'
            );
        case 'gate':
            return 'Rejects ' + m.saved + ' unwanted requests. ' + (m.input - m.saved) + ' need the app.';
        case 'lb':
            return (
                'Spreads ' + m.input + ' requests across ' + f.meters.app!.capacity / 100 + ' healthy servers.'
            );
        case 'app':
            return (
                (m.offline
                    ? 'No server reachable. '
                    : !d.pools.lb && d.pools.app! > 1
                      ? 'Only the first server is reachable. '
                      : '') +
                (m.input - extra) +
                ' real requests compete for ' +
                Math.max(0, m.capacity - extra) +
                ' of ' +
                m.capacity +
                ' slots.' +
                (extra ? ' Unwanted traffic takes up to ' + extra + ' slots.' : '') +
                ' ' +
                (m.input - extra - m.lost) +
                ' go on.'
            );
        case 'queue':
            return (
                m.input +
                ' waiting and new jobs compete for ' +
                m.capacity +
                ' slots. ' +
                f.meters.worker!.input +
                ' fit before this second’s processing step.'
            );
        case 'worker':
            return (
                (m.offline ? 'Workers paused. ' : '') +
                Math.min(m.input, m.capacity) +
                ' jobs go to storage. ' +
                f.pending +
                ' wait for the next second.'
            );
        case 'replica':
            return (
                m.saved +
                ' of ' +
                m.input +
                ' eligible reads finish here. ' +
                (m.input - m.saved) +
                ' overflow reads go to the primary along with the other operations.'
            );
        case 'shard':
            return (
                m.input +
                ' operations spread across ' +
                d.pools.shard +
                ' partitions.' +
                (w.hot ? ' The busiest takes at least ' + w.hot + '% of the load.' : '')
            );
        case 'db':
        case 'search':
        case 'files':
            return (
                (m.offline
                    ? 'The primary is down. '
                    : k === 'db' && (incident === 'zone' || incident === 'db')
                      ? 'The standby takes over. '
                      : '') +
                (m.input - m.lost) +
                ' of ' +
                m.input +
                ' operations finish here. Capacity is ' +
                m.capacity +
                ' per second.'
            );
    }
}
export function Trace({
    index,
    frame: f,
    design: d,
    work: w,
}: {
    index: number;
    frame: Frame;
    design: Design;
    work: Work;
}) {
    return (
        <div className="ac-trace">
            <h3>
                Second {index + 1} · {phases[f.phase]}
            </h3>
            {f.phase === 1 && w.incident !== 'none' && <div className="ac-tip">{incidents[w.incident]}</div>}
            {nodesOf(d).map((k) => {
                const m = f.meters[k]!;
                return (
                    <div className="ac-ref" key={k}>
                        <Part kind={k} />
                        <p>
                            <b>
                                {name(k)}
                                {d.pools[k]! > 1 ? ' ×' + d.pools[k] : ''}
                            </b>
                            {m.lost > 0 && <strong className="ac-warn"> · {m.lost} dropped</strong>}
                            <br />
                            {explain(k, f, d, w)}
                        </p>
                    </div>
                );
            })}
            <p>
                <b>This second</b> · {f.finished} finished · {f.dropped} dropped · {f.pending} waiting
            </p>
        </div>
    );
}
