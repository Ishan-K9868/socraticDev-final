"""The second deliverable for each repair, with independent expected outputs.

Each function receives the original request and the service result. Examples are
explicit oracles, never calculated by running a submitted function in the API.
"""
FEATURES = {
    1: (
        "Finance needs receipt counts by customer. Return a mapping with one key per recipient.",
        "from collections import Counter\n    return dict(Counter(result))",
        [{"A": 1}, {"A": 1, "B": 1}, {"a": 2, "b": 1}, {}],
    ),
    2: (
        "Return the number of commit attempts rejected, including ones without a quote.",
        "return sum(op == 'commit' for op, *_ in data[1]) - len(result)",
        [1, 0, 1, 0],
    ),
    3: (
        "Report the percentage of submitted edits rejected, rounded down, or 0 without edits.",
        "total = len(data[1])\n    return 100 * (total - result[1]) // total if total else 0",
        [50, 0, 33, 100],
    ),
    4: (
        "Count staged notifications that never got published, including unfinished work.",
        "return sum(op == 'add' for op, _ in data) - len(result)",
        [1, 0, 2, 0],
    ),
    5: (
        "Group current parcel IDs by state. Sort each list of IDs.",
        "groups = {}\n    for parcel, state in sorted(result.items()):\n        groups.setdefault(state, []).append(parcel)\n    return groups",
        [{"done": ["a"]}, {"ok": ["b"]}, {"x": ["a"], "y": ["b"]}, {}],
    ),
    6: (
        "Produce a deduplicated preview in encounter order. Items are scalar IDs.",
        "return list(dict.fromkeys(result))",
        [[1], [2], [3], []],
    ),
    7: (
        "Return the cursor for the next call, keeping the incoming cursor on an empty page.",
        "return result[-1] if result else data[1]",
        [[4, 2], [2, 2], [3, 1], [0, 0]],
    ),
    8: (
        "Return sorted keys removed by the patch. Ignore missing keys that never existed.",
        "return Object.keys(data[0]).filter(k=>!Object.hasOwn(result,k)).sort()",
        [[], ["x"], ["x"], []],
    ),
    9: (
        "Return the percentage of unrecognized orders, rounded down. Empty traffic gives zero.",
        "return data.length ? Math.floor(100*result.OTHER/data.length) : 0",
        [100, 0, 75, 0],
    ),
    10: (
        "For reconciliation return distinct IDs ordered by numeric value ascending. Preserve their input order when magnitudes tie.",
        "return [...result].sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0)",
        [["9007199254740992", "9007199254740993"], ["1"], ["2", "3", "03"], []],
    ),
    11: (
        "Return zero-based lookup indices where the cached quote differs from the fallback.",
        "return [i for i, price in enumerate(result) if price != data[i][2]]",
        [[], [1], [], []],
    ),
    12: (
        "Return sorted distinct product IDs deleted at least once that are still absent at the end.",
        "return sorted({key for op,key,_ in data if op == 'delete'} - set(result))",
        [["a"], [], ["a"], []],
    ),
    13: (
        "Count the start requests saved by coalescing.",
        "return sum(op=='start' for op,key in data) - len(result)",
        [1, 0, 1, 0],
    ),
    14: (
        "Return the sorted distinct handles whose most recent lookup missed. Ignore handles never looked up.",
        "keys = [key for op,key,_ in data if op == 'get']\n    last = dict(zip(keys,result))\n    return sorted(k for k,v in last.items() if v is None)",
        [[], ["x"], [], []],
    ),
    15: (
        "Report unique queries no longer cached, in first-seen order.",
        "kept = set(result)\n    return [k for k in dict.fromkeys(data[1]) if k not in kept]",
        [["b"], [], [], ["a"]],
    ),
    16: (
        "Count responses discarded as obsolete.",
        "return data.filter(([op]:string[])=>op==='done').length-result.length",
        [1, 0, 1, 0],
    ),
    17: (
        "Report the total number of notification deliveries across emits.",
        "return result.reduce((total:number,n:number)=>total+n,0)",
        [0, 1, 1, 0],
    ),
    18: (
        "Return hidden, moved or unchanged for the edited row.",
        "return result < 0 ? 'hidden' : result === data[1] ? 'unchanged' : 'moved'",
        ["moved", "unchanged", "hidden", "moved"],
    ),
    19: (
        "Count state transitions from nonnegative to negative, including the initial zero.",
        "return result.filter((v:number,i:number)=>v<0 && (i===0 || result[i-1]>=0)).length",
        [0, 0, 1, 0],
    ),
    20: (
        "Return zero-based batch indices where a previously nonempty cart became empty at batch end.",
        "return result.flatMap((v:number,i:number)=>v===0 && result[i-1]>0 ? [i] : [])",
        [[], [1], [1], []],
    ),
    21: (
        "Return the signed local offset from UTC in minutes for that occurrence.",
        "from datetime import datetime\n    delta = datetime.fromisoformat(data[0]) - datetime.fromisoformat(result)\n    return int(delta.total_seconds() / 60)",
        [-300, -300, -240, -240],
    ),
    22: (
        "For hourly billing return the signed adjustment in minutes compared with a normal day.",
        "return int((result - 24) * 60)",
        [-60, 0, 60, -60],
    ),
    23: (
        "Return [count before the window, count at or after its end].",
        "before = sum(t < data[0] for t in data[2])\n    return [before, len(data[2])-before-result]",
        [[0, 1], [1, 0], [0, 1], [0, 1]],
    ),
    24: (
        "Return the first expired sample index or -1 if time remained.",
        "return result.index(0) if 0 in result else -1",
        [-1, -1, 1, 0],
    ),
    25: (
        "Flag dates that were clamped. Return only those ISO strings.",
        "return [d for d in result if d[-2:] != data[0][-2:]]",
        [["2024-02-29"], [], ["2025-02-28"], []],
    ),
    26: (
        "Return the planned waits in milliseconds before consumed retries. Start at 100 and double each time.",
        "return [100 * 2**i for i in range(result-1)]",
        [[], [100], [100, 200], []],
    ),
    27: (
        "Report zero-based attempts whose actual cost exceeded the allotted timeout.",
        "return [i for i, limit in enumerate(result) if data[2][i] > limit]",
        [[1], [], [], []],
    ),
    28: (
        "Return IDs refused after shutdown in arrival order, ignoring control events.",
        "tail = data[data.index('stop')+1:] if 'stop' in data else []\n    return [j for j in tail if j not in ('stop','tick')]",
        [["b"], [], ["c"], ["x"]],
    ),
    29: (
        "Report total attempts consumed, counting failed attempts too.",
        "return sum(min(3, n+1) for _,n in data)",
        [4, 1, 6, 0],
    ),
    30: (
        "Count rejected starts. Do not count terminal events.",
        "return sum(op == 'start' for op,_ in data[1]) - len(result)",
        [0, 0, 2, 1],
    ),
    31: (
        "Return indices that received an extra cent above the base share.",
        "return [i for i,n in enumerate(result) if n > data[0]//data[1]]",
        [[0], [], [0, 1], []],
    ),
    32: (
        "Return the indices of orders with net negative sales.",
        "return [i for i,(paid,refunded) in enumerate(data) if sum(paid)<sum(refunded)]",
        [[], [], [1], []],
    ),
    33: (
        "Return the indices of nonempty cohorts whose exact conversion rate is below the exact global rate.",
        "sales = sum(p for p,_ in data)\n    visits = sum(v for _,v in data)\n    return [i for i,(p,v) in enumerate(data) if p*visits < sales*v]",
        [[1], [], [], []],
    ),
    34: (
        "Return the names of zero-stock stores sorted alphabetically.",
        "return sorted(k for k,v in result.items() if v == 0)",
        [["b"], [], ["a"], []],
    ),
    35: (
        "Report the longest consecutive run of missing readings.",
        "best = gap = 0\n    for v in data:\n        gap = gap + 1 if v is None else 0\n        best = max(best,gap)\n    return best",
        [1, 0, 1, 0],
    ),
    36: (
        "Report [number of records, maximum column count]. Use zero width for no records.",
        "return [len(result), max(map(len,result),default=0)]",
        [[1, 2], [2, 2], [1, 4], [0, 0]],
    ),
    37: (
        "Count Unicode code points emitted for every chunk, not bytes.",
        "return list(map(len,result))",
        [[0, 1], [1, 1], [0, 0, 2], []],
    ),
    38: (
        "Return the earliest original spelling of each distinct name in first-seen order.",
        "const first = new Map<string,string>()\n  for (const v of data) if (!first.has(v.normalize())) first.set(v.normalize(),v)\n  return [...first.values()]",
        [["é"], ["alice", "bob"], ["①", "1", "a", "A"], []],
    ),
    39: (
        "Return indices of present but invalid settings, excluding null inputs.",
        "return result.flatMap((v:unknown,i:number)=>v===null && data[i]!==null ? [i] : [])",
        [[], [], [2, 3], []],
    ),
    40: (
        "Return the UTF-8 byte length of every line, excluding delimiters.",
        "return result.map((v:string)=>new TextEncoder().encode(v).length)",
        [[1, 2], [1], [0, 0, 2], []],
    ),
    41: (
        "If the build is valid, return all prerequisite-free task IDs sorted alphabetically, including implicit leaves. Otherwise return null.",
        "if not result: return None\n    nodes = set(data).union(*data.values())\n    return sorted(n for n in nodes if not data.get(n))",
        [["d"], None, None, []],
    ),
    42: (
        "Report savings versus the cheapest direct edge. Return null if there is no direct service.",
        "edges, start, end = data\n    direct = [p for a,b,p in edges if (a,b)==(start,end)]\n    return min(direct)-result if direct else None",
        [6, None, 0, None],
    ),
    43: (
        "Return the minimum number of boxes required to achieve the optimal filled volume.",
        "counts = {0:0}\n    for size in data[1]:\n        for v,n in list(counts.items()):\n            if v+size<=result:\n                counts[v+size]=min(counts.get(v+size,n+1),n+1)\n    return counts[result]",
        [1, 2, 2, 0],
    ),
    44: (
        "Return how many eligible suggestions remain beyond the displayed page.",
        "return data[0].filter((row:[string,boolean])=>row[1]).length-result.length",
        [0, 0, 1, 1],
    ),
    45: (
        "Return the earliest arrival index reaching the maximum count or -1 for no arrivals.",
        "return result.index(max(result)) if result else -1",
        [0, 1, 1, -1],
    ),
    46: (
        "List missing customer IDs once in request order. Names are never null for known customers.",
        "return list(dict.fromkeys(i for i,name in zip(data[0],result[0]) if name is None))",
        [[], ["x"], [], ["a"]],
    ),
    47: (
        "Return the next unread offset when more lines remain, otherwise null.",
        "return result[1] if result[1] < len(data[1]) else None",
        [1, None, 0, None],
    ),
    48: (
        "Indicate whether the observable snapshot content changed.",
        "return result != data[0]",
        [False, True, True, False],
    ),
    49: (
        "Return the number of records processed after restart.",
        "return len(result[1])-result[0]",
        [2, 0, 2, 1],
    ),
    50: (
        "Return the size of the last successful write, or zero for empty input.",
        "return len(result[0]) - (result[1]-1)*data[1] if result[1] else 0",
        [1, 1, 0, 2],
    ),
}
