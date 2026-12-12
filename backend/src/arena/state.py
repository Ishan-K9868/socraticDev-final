from .catalog import case

CACHE = "https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside"
REACT = "https://react.dev/reference/react/useEffect"
case(
    11,
    "Wrong currency at checkout",
    0,
    "A price cache returns a different market’s price. Each lookup supplies [sku, currency, fallback cents]. Return the first price seen per pair at each lookup. Keys may contain punctuation.",
    "Which arguments affect price?",
    "Use a tuple so different pairs cannot collide through delimiter concatenation.",
    "How do you invalidate every currency for one SKU?",
    CACHE,
    """def cache_key(sku, currency):
    return sku, currency
---
def run(lookups):
    cache = {}
    return [cache.setdefault(cache_key(s, c), p) for s, c, p in lookups]""",
    [
        ("return sku, currency", "return sku"),
        ("return sku, currency", "return currency"),
        ("return sku, currency", "return sku + ':' + currency"),
    ],
    [
        ([["x", "A", 1], ["x", "B", 2]], [1, 2]),
        ([["a", "X", 2], ["a", "X", 9]], [2, 2]),
        ([["a:b", "c", 1], ["a", "b:c", 2], ["z", "c", 3]], [1, 2, 3]),
        ([], []),
    ],
)

case(
    12,
    "Deleted products return",
    2,
    "A read finishes after invalidation and resurrects a product. Replay [read, id, captured value], [delete, id, null] or [finish, id, null]. One outstanding read per product. Return the surviving cache.",
    "Remember the generation when a read begins.",
    "Compare per-key generations at completion. Delete increments the generation even when no value is cached.",
    "What happens if generation numbers are recycled?",
    CACHE,
    """def fresh(captured, current):
    return captured == current
---
def run(ops):
    generations, pending, cache = {}, {}, {}
    for op, key, value in ops:
        version = generations.get(key, 0)
        if op == 'read':
            pending[key] = version, value
        elif op == 'delete':
            cache.pop(key, None)
            generations[key] = version + 1
        else:
            captured, data = pending.pop(key)
            if fresh(captured, version):
                cache[key] = data
    return cache""",
    [
        ("captured == current", "captured <= current"),
        ("captured == current", "current == 0"),
        ("version + 1", "1"),
    ],
    [
        ([["read", "a", 1], ["delete", "a", None], ["finish", "a", None]], {}),
        ([["read", "x", 1], ["finish", "x", None]], {"x": 1}),
        (
            [
                ["delete", "a", None],
                ["read", "a", 2],
                ["delete", "a", None],
                ["finish", "a", None],
                ["delete", "b", None],
                ["read", "b", 3],
                ["finish", "b", None],
            ],
            {"b": 3},
        ),
        ([], {}),
    ],
)

case(
    13,
    "Dashboard stampede",
    2,
    "Overlapping refreshes overload the origin. For [start, key] requests return the keys that trigger a new fetch. Concurrent callers share work for that key until either ok or error.",
    "Does a failed fetch remain in flight?",
    "Track outstanding keys independently. Always clear on settlement so a retry can start.",
    "How should one caller cancelling affect other waiters?",
    "https://pkg.go.dev/golang.org/x/sync/singleflight",
    """def launch(active, key):
    return key not in active
---
def run(events):
    active, calls = set(), []
    for event, key in events:
        if event == 'start':
            if launch(active, key):
                calls.append(key)
                active.add(key)
        else:
            active.discard(key)
    return calls""",
    [
        ("key not in active", "True"),
        ("key not in active", "not active"),
        ("else:", "elif event == 'ok':"),
    ],
    [
        ([["start", "a"], ["start", "a"]], ["a"]),
        ([["start", "x"], ["ok", "x"], ["start", "x"]], ["x", "x"]),
        (
            [["start", "a"], ["start", "b"], ["error", "a"], ["start", "a"], ["start", "b"]],
            ["a", "b", "a"],
        ),
        ([], []),
    ],
)

case(
    14,
    "Handle still available",
    1,
    "A lookup caches null for a missing handle. Replay [create or get, handle, value]. Create sets the owner, including replacements. Get returns the cached owner or null. Return all get results.",
    "Null is a cache entry too.",
    "Invalidate on every successful write, including a write that replaces a cached miss.",
    "How would you coordinate invalidation across instances?",
    CACHE,
    """def on_write(cache, name):
    cache.pop(name, None)
---
def run(events):
    owners, cache, out = {}, {}, []
    for op, key, owner in events:
        if op == 'create':
            owners[key] = owner
            on_write(cache, key)
        else:
            out.append(cache.setdefault(key, owners.get(key)))
    return out""",
    [
        ("cache.pop(name, None)", "pass"),
        ("cache.pop(name, None)", "if cache.get(name): cache.pop(name)"),
        ("cache.pop(name, None)", "if cache.get(name) is None: cache.pop(name, None)"),
    ],
    [
        ([["get", "x", None], ["create", "x", 4], ["get", "x", None]], [None, 4]),
        ([["get", "x", None]], [None]),
        ([["create", "a", 1], ["get", "a", None], ["create", "a", 2], ["get", "a", None]], [1, 2]),
        ([], []),
    ],
)

case(
    15,
    "Hot searches evicted",
    1,
    "Return the search cache from oldest to newest after [capacity, query strings]. Every access refreshes recency. Capacity may be zero.",
    "Updating an existing dict key does not move it.",
    "Remove and reinsert hits, then evict the oldest entry only when over capacity.",
    "How would you keep eviction constant-time?",
    "https://docs.python.org/3/library/collections.html#ordereddict-objects",
    """def touch(cache, key):
    cache.pop(key, None)
    cache[key] = True
---
def run(data):
    capacity, queries = data
    cache = {}
    for key in queries:
        touch(cache, key)
        if len(cache) > capacity:
            del cache[next(iter(cache))]
    return list(cache)""",
    [
        ("cache.pop(key, None)", "pass"),
        ("len(cache) > capacity", "len(cache) >= capacity"),
        ("iter(cache)", "reversed(cache)"),
    ],
    [
        ([2, ["a", "b", "a", "c"]], ["a", "c"]),
        ([3, ["a"]], ["a"]),
        ([2, ["x", "y", "x"]], ["y", "x"]),
        ([0, ["a"]], []),
    ],
)

case(
    16,
    "Yesterday’s search results",
    1,
    "A slow search overwrites the new result. Events are [start or done, unique request id, text]. Return accepted result texts. Only the latest started request can update the view. IDs need not increase.",
    "Compare intent order with completion order.",
    "Track the last start, not the largest ID or last completion.",
    "What changes if two search panels share one client?",
    REACT,
    """export function accepts(active: number, completed: number) {
  return active === completed
}
---
export function run(events: [string, number, string][]) {
  let active = -1
  const shown: string[] = []
  for (const [op, id, text] of events) {
    if (op === 'start') active = id
    else if (accepts(active,id)) shown.push(text)
  }
  return shown
}""",
    [
        ("active === completed", "true"),
        ("active = id", "active = Math.max(active,id)"),
        ("active === completed", "completed >= active"),
    ],
    [
        ([["start", 1, ""], ["start", 2, ""], ["done", 2, "new"], ["done", 1, "old"]], ["new"]),
        ([["start", 0, ""], ["done", 0, "a"]], ["a"]),
        ([["start", 8, ""], ["start", 3, ""], ["done", 8, "bad"], ["done", 3, "ok"]], ["ok"]),
        ([], []),
    ],
)

case(
    17,
    "Echoing notifications",
    0,
    "Reopening a view duplicates alerts. Replay [mount, view], [leave, view] and [emit, message]. Return subscriber counts at each emit. Mount and leave are idempotent per view.",
    "Cleanup must target exactly the subscription being removed.",
    "Model subscriptions as a set of live view IDs. Cleanup only that view.",
    "Where should cleanup happen in a React component?",
    REACT,
    """export function unsubscribe(live: Set<string>, view: string) {
  live.delete(view)
}
---
export function run(events: [string,string][]) {
  const live = new Set<string>()
  const counts: number[] = []
  for (const [op, value] of events) {
    if (op === 'mount') live.add(value)
    else if (op === 'leave') unsubscribe(live,value)
    else counts.push(live.size)
  }
  return counts
}""",
    [
        ("live.delete(view)", "return"),
        ("live.delete(view)", "live.clear()"),
        ("live.delete(view)", "live.delete([...live][0])"),
    ],
    [
        ([["mount", "a"], ["leave", "a"], ["emit", "x"]], [0]),
        ([["mount", "z"], ["emit", "x"]], [1]),
        (
            [
                ["mount", "a"],
                ["mount", "b"],
                ["leave", "b"],
                ["leave", "b"],
                ["emit", "x"],
                ["leave", "a"],
                ["emit", "y"],
            ],
            [1, 0],
        ),
        ([], []),
    ],
)

case(
    18,
    "Edit follows the wrong row",
    1,
    "After sorting, a draft lands on a different user. Given [original unique IDs, edited index, visible IDs], return the new index of the edited user or -1 when filtered out.",
    "Does the index identify a person?",
    "Carry stable identity across reorderings, then locate it in the visible collection.",
    "How would you preserve selection across pages?",
    "https://react.dev/learn/rendering-lists",
    """export function locate(visible: string[], id: string, previous: number) {
  return visible.indexOf(id)
}
---
export function run([ids, editing, visible]: [string[],number,string[]]) {
  const target = ids[editing]
  return locate(visible, target, editing)
}""",
    [
        ("visible.indexOf(id)", "previous"),
        ("visible.indexOf(id)", "Math.max(0,visible.indexOf(id))"),
        ("ids[editing]", "ids[0]"),
    ],
    [
        ([["a", "b"], 0, ["b", "a"]], 1),
        ([["z"], 0, ["z"]], 0),
        ([["a", "b"], 1, ["a"]], -1),
        ([["a", "b"], 1, ["b", "a"]], 0),
    ],
)

case(
    19,
    "Rollback ate my likes",
    2,
    "Optimistic updates can overlap. Replay [add, unique ID, signed delta] then optionally [reject, ID, 0]. Return the counter after each event, starting at 0. Duplicate rejections are no-ops.",
    "Which mutation owns each delta?",
    "Undo only the rejected contribution and consume its record once. Restoring an old snapshot loses later updates.",
    "Would an inverse delta work for text replacement?",
    "https://redux-toolkit.js.org/rtk-query/usage/manual-cache-updates",
    """export function rollback(now: number, before: number, delta: number) {
  return now - delta
}
---
export function run(events: [string,string,number][]) {
  let total = 0
  const pending = new Map<string,[number,number]>()
  return events.map(([op,id,n]) => {
    if (op === 'add') {
      pending.set(id,[total,n])
      total += n
    } else if (pending.has(id)) {
      total = rollback(total,...pending.get(id)!)
      pending.delete(id)
    }
    return total
  })
}""",
    [("now - delta", "before"), ("now - delta", "now - 1"), ("pending.delete(id)", "void id")],
    [
        ([["add", "a", 1], ["add", "b", 2], ["reject", "a", 0]], [1, 3, 2]),
        ([["add", "x", 1], ["reject", "x", 0]], [1, 0]),
        ([["add", "z", -3], ["reject", "z", 0], ["reject", "z", 0]], [-3, 0, 0]),
        ([], []),
    ],
)

case(
    20,
    "Lost cart clicks",
    0,
    "Rapid clicks get batched by the UI. Input is a list of batches of signed unit changes. Starting at zero, clamp after each individual change at zero. Return the quantity after each batch.",
    "Which quantity does the second update observe?",
    "Reduce over the pending state and clamp each step. Aggregating first loses intermediate zero crossings.",
    "How would you write the React state updater?",
    "https://react.dev/learn/queueing-a-series-of-state-updates",
    """export function flush(start: number, clicks: number[]) {
  return clicks.reduce((qty,n) => Math.max(0,qty+n), start)
}
---
export function run(batches: number[][]) {
  let count = 0
  return batches.map(batch => {
    count = flush(count,batch)
    return count
  })
}""",
    [("0,qty+n", "0,start+n"), ("Math.max(0,qty+n)", "qty+n"), ("qty+n", "qty+1")],
    [
        ([[1, 1], [1]], [2, 3]),
        ([[1], [-1]], [1, 0]),
        ([[-1, 1], [-1, -1], []], [1, 0, 0]),
        ([], []),
    ],
)
