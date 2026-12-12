from .catalog import case

GRAPH = "https://docs.python.org/3/library/graphlib.html"
IO = "https://docs.python.org/3/library/io.html"

case(
    41,
    "Circular build plans",
    2,
    "Given a mapping of tasks to prerequisites, return true if all tasks can be scheduled. Missing keys are leaves. Shared prerequisites are valid. A cycle in any component blocks the build.",
    "Which nodes are on your current path?",
    "Separate the active recursion stack from completed tasks. Only an edge into the active stack proves a cycle.",
    "How would you support a chain longer than the recursion limit?",
    GRAPH,
    """def valid(node, graph, active, done):
    if node in active:
        return False
    if node in done:
        return True
    active.add(node)
    for child in graph.get(node, []):
        if not valid(child, graph, active, done):
            return False
    active.remove(node)
    done.add(node)
    return True
---
def run(graph):
    done = set()
    return all(valid(node, graph, set(), done) for node in graph)""",
    [
        ("active.remove(node)", "pass"),
        ("if node in active:", "if node in active and node in done:"),
        ("for node in graph)", "for node in list(graph)[:1])"),
    ],
    [
        ({"a": ["b", "c"], "b": ["d"], "c": ["d"]}, True),
        ({"a": ["b"], "b": ["a"]}, False),
        ({"x": [], "a": ["a"]}, False),
        ({}, True),
    ],
)

case(
    42,
    "The expensive shortcut",
    2,
    "Find minimum fare for [directed edges of [from,to,cost], start, destination]. Fares are nonnegative integers. Return -1 if unreachable and 0 for travel to self.",
    "Is a discovered route necessarily the cheapest?",
    "Use a min-heap ordered by total fare. Finalize when popped, skipping stale entries. Zero-cost edges are valid.",
    "What changes if refunds create negative edges?",
    "https://networkx.org/documentation/stable/reference/algorithms/shortest_paths/dijkstra.html",
    """from heapq import heappop, heappush

def cheapest(graph, start, end):
    frontier = [(0, start)]
    seen = set()
    while frontier:
        fare, stop = heappop(frontier)
        if stop == end:
            return fare
        if stop in seen:
            continue
        seen.add(stop)
        for dest, fee in graph.get(stop, []):
            heappush(frontier, (fare + fee, dest))
    return -1
---
def run(data):
    edges, start, end = data
    graph = {}
    for a,b,cost in edges:
        graph.setdefault(a, []).append((b,cost))
    return cheapest(graph, start, end)""",
    [
        ("heappush(frontier, (fare + fee, dest))", "frontier.append((fare + fee, dest))"),
        ("fare + fee", "fare + max(1,fee)"),
        ("return -1", "return 0"),
    ],
    [
        ([[["a", "c", 9], ["a", "b", 1], ["b", "c", 2]], "a", "c"], 3),
        ([[], "x", "x"], 0),
        ([[["x", "y", 0], ["y", "x", 1]], "x", "y"], 0),
        ([[], "x", "z"], -1),
    ],
)

case(
    43,
    "Phantom boxes",
    2,
    "Given [capacity, positive integer box sizes] maximize filled volume without exceeding capacity. Each physical box can be used at most once, even though sizes may repeat.",
    "Can an update reuse a value written during the same iteration?",
    "Update the capacity array backwards. Ascending iteration lets a single item contribute repeatedly.",
    "How would you reconstruct the chosen subset?",
    "https://cp-algorithms.com/dynamic_programming/knapsack.html",
    """def add_box(dp, size):
    for limit in range(len(dp)-1, size-1, -1):
        dp[limit] = max(dp[limit], size + dp[limit-size])
---
def run(data):
    capacity, sizes = data
    dp = [0] * (capacity+1)
    for size in sizes:
        add_box(dp, size)
    return dp[-1]""",
    [
        ("len(dp)-1, size-1, -1", "size, len(dp)"),
        ("in sizes:", "in set(sizes):"),
        ("size-1, -1", "size, -1"),
    ],
    [([8, [4]], 4), ([7, [3, 4]], 7), ([10, [5, 5]], 10), ([0, [1]], 0)],
)

case(
    44,
    "Empty autocomplete",
    1,
    "Input is [ranked [name, active] pairs, limit]. Return up to limit active names in the original ranking. Inactive entries must not consume slots.",
    "Where does the cutoff belong?",
    "Filter before taking the requested prefix. Preserve rank instead of sorting again.",
    "How do you handle a paginated upstream ranking?",
    "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/filter",
    """export function eligible(rows: [string,boolean][], limit: number) {
  return rows.filter(row=>row[1]).slice(0,limit)
}
---
export function run([rows,limit]: [[string,boolean][],number]) {
  return eligible(rows,limit).map(row=>row[0])
}""",
    [
        ("rows.filter(row=>row[1]).slice(0,limit)", "rows.slice(0,limit).filter(row=>row[1])"),
        (".slice(0,limit)", ".slice(0,limit+1)"),
        (".map(row=>row[0])", ".map(row=>row[0]).sort()"),
    ],
    [
        ([[["x", False], ["a", True]], 1], ["a"]),
        ([[], 1], []),
        ([[["z", True], ["a", True], ["b", True]], 2], ["z", "a"]),
        ([[["b", True]], 0], []),
    ],
)

case(
    45,
    "Late telemetry spike",
    2,
    "Given [positive width, timestamps in arrival order], report a count after each arrival. Count all received events in (maximum timestamp seen minus width, maximum seen]. Preserve duplicates.",
    "Arrival time and event time may disagree.",
    "Maintain a nondecreasing watermark and a heap ordered by event time. Evict all timestamps at or below the cutoff.",
    "How would you bound state at extreme event rates?",
    "https://beam.apache.org/documentation/programming-guide/#windowing",
    """from heapq import heappush, heappop

def record(events, stamp, cutoff):
    heappush(events, stamp)
    while events and events[0] <= cutoff:
        heappop(events)
    return len(events)
---
def run(data):
    width, times = data
    latest = float('-inf')
    counts, events = [], []
    for t in times:
        latest = max(latest,t)
        counts.append(record(events,t,latest-width))
    return counts""",
    [
        ("heappush(events, stamp)", "events.append(stamp)"),
        ("<= cutoff", "< cutoff"),
        ("max(latest,t)", "t"),
    ],
    [
        ([5, [9, 1]], [1, 1]),
        ([5, [1, 2]], [1, 2]),
        ([3, [2, 2, 5, 0]], [1, 2, 1, 1]),
        ([1, []], []),
    ],
)

case(
    46,
    "A query per customer",
    1,
    "Given [requested IDs, name lookup], return [ordered names with null for misses, number of database reads]. Use the repository interface. One batch read for any nonempty request and zero for empty input.",
    "Fetch once but reconstruct per original position.",
    "Batch distinct IDs then map over the original IDs. Do not drop missing or repeated records.",
    "How would a database parameter limit affect batching?",
    "https://docs.djangoproject.com/en/stable/ref/models/querysets/#prefetch-related",
    """def names(repo, ids):
    found = repo.fetch(set(ids)) if ids else {}
    return [found.get(i) for i in ids]
---
class Directory:
    def __init__(self, data):
        self.data = data
        self.queries = 0

    def fetch(self, ids):
        self.queries += 1
        return {i: self.data[i] for i in ids if i in self.data}

def run(data):
    ids, rows = data
    repo = Directory(rows)
    return [names(repo, ids), repo.queries]""",
    [
        (
            "found = repo.fetch(set(ids)) if ids else {}\n    return [found.get(i) for i in ids]",
            "return [repo.fetch([i]).get(i) for i in ids]",
        ),
        (" if ids else {}", ""),
        ("for i in ids]", "for i in ids if i in found]"),
    ],
    [
        ([["a", "b"], {"a": "Ann", "b": "Bea"}], [["Ann", "Bea"], 1]),
        ([["x"], {}], [[None], 1]),
        ([[], {}], [[], 0]),
        ([["x", "x", "a"], {"x": "X"}], [["X", "X", None], 1]),
    ],
)

case(
    47,
    "Archive stalls before first byte",
    1,
    "Export a preview of the first n lines. Input is [n, strings]. Return [preview, source reads]. Read exactly the necessary rows, including when n is zero. Source is a one-pass iterator.",
    "Check whether you materialize the entire source.",
    "Use islice to pull only the requested prefix. A loop checking the limit after fetching reads one extra item.",
    "What happens if the consumer cancels midway?",
    IO,
    """from itertools import islice

def preview(source, limit):
    return list(islice(source, limit))
---
def run(data):
    limit, lines = data
    reads = []
    def stream():
        for line in lines:
            reads.append(1)
            yield line
    return [preview(stream(), limit),len(reads)]""",
    [
        ("list(islice(source, limit))", "list(source)[:limit]"),
        ("source, limit))", "source, limit+1))[:limit]"),
        ("source, limit))", "source, max(1,limit)))"),
    ],
    [
        ([1, ["a", "b", "c"]], [["a"], 1]),
        ([3, ["x"]], [["x"], 1]),
        ([0, ["x"]], [[], 0]),
        ([2, []], [[], 0]),
    ],
)

case(
    48,
    "Torn snapshots",
    1,
    "Given [old text, string chunks, crash index or null], return what readers see after an update. A crash before the indexed chunk leaves the old text intact. A successful empty write clears it.",
    "At which point is the new version complete?",
    "Stage the entire replacement and publish only on success. A real filesystem also needs a durability strategy.",
    "How do atomic rename and fsync differ?",
    "https://docs.python.org/3/library/os.html#os.replace",
    """def publish(old, staged, complete):
    return staged if complete else old
---
def run(data):
    old, chunks, failure = data
    staged = ''
    for i, chunk in enumerate(chunks):
        if i == failure:
            return publish(old, staged, False)
        staged += chunk
    return publish(old, staged, True)""",
    [
        ("staged if complete else old", "staged"),
        ("if complete else old", "if complete and staged else old"),
        ("staged if complete else old", "old + staged if complete else old"),
    ],
    [
        (["old", ["a", "b"], 1], "old"),
        (["old", ["a", "b"], None], "ab"),
        (["old", [], None], ""),
        (["v", ["t"], 0], "v"),
    ],
)

case(
    49,
    "Skipped batch after restart",
    2,
    "Input is [records, crash index]. The process crashes before writing that zero-based index and resumes once. Return [durable count at crash, records after recovery]. Preserve duplicates.",
    "Point recovery at the first uncommitted record.",
    "Resume at the failed index. Committing the offset early loses data, committing too late duplicates the last write.",
    "How would you handle a crash after writing but before checkpointing?",
    "https://kafka.apache.org/documentation/#semantics",
    """def resume_index(failed):
    return failed
---
def run(data):
    records, crash = data
    durable = records[:crash]
    offset = resume_index(crash)
    return [len(durable), durable + records[offset:]]""",
    [
        ("return failed", "return failed + 1"),
        ("return failed", "return max(0,failed - 1)"),
        ("return failed", "return 0"),
    ],
    [
        ([[1, 2, 3], 1], [1, [1, 2, 3]]),
        ([[], 0], [0, []]),
        ([["x", "y"], 0], [0, ["x", "y"]]),
        ([[1, 1, 2], 2], [2, [1, 1, 2]]),
    ],
)

case(
    50,
    "Truncated download",
    1,
    "Given [text, positive write limit], copy the full text to a sink accepting at most that many characters per call. Return [copied text, minimal call count]. No calls for empty text.",
    "A write reports how many characters it actually accepted.",
    "Advance by the returned count until nothing remains. With a real sink, handle zero-progress separately.",
    "How would backpressure affect a nonblocking sink?",
    IO,
    """def transfer(text, write):
    while text:
        count = write(text)
        text = text[count:]
---
def run(data):
    text, limit = data
    chunks = []
    def write(part):
        chunks.append(part[:limit])
        return len(chunks[-1])
    transfer(text, write)
    return [''.join(chunks), len(chunks)]""",
    [
        ("text[count:]", "text[len(text):]"),
        ("count = write(text)", "count = write(text[:1])"),
        ("text[count:]", "text[count+1:]"),
    ],
    [
        (["abcde", 2], ["abcde", 3]),
        (["x", 4], ["x", 1]),
        (["", 2], ["", 0]),
        (["🦉abc", 2], ["🦉abc", 2]),
    ],
)
