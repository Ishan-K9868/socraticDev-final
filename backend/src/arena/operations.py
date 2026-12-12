from .catalog import case

ZONE = "https://docs.python.org/3/library/zoneinfo.html"
RETRY = "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/"
TASK = "https://docs.celeryq.dev/en/stable/userguide/tasks.html"
case(
    21,
    "The repeated hour",
    2,
    "A New York renewal runs an hour early in November. Input is [valid local ISO minute, occurrence 0 or 1]. Return UTC YYYY-MM-DD HH:MM. For ambiguous times 1 means the second occurrence. Ordinary times use either.",
    "Check the fold attribute.",
    "Attach the local zone with the supplied fold before converting to UTC. Neither a fixed offset nor a fixed fold covers both occurrences.",
    "What would you do with a nonexistent local time in spring?",
    ZONE,
    """from zoneinfo import ZoneInfo

def localize(wall, occurrence):
    return wall.replace(tzinfo=ZoneInfo('America/New_York'), fold=occurrence)
---
from datetime import datetime, timezone

def run(data):
    text, occurrence = data
    local = localize(datetime.fromisoformat(text), occurrence)
    return local.astimezone(timezone.utc).strftime('%Y-%m-%d %H:%M')""",
    [
        ("fold=occurrence", "fold=0"),
        ("fold=occurrence", "fold=1"),
        ("America/New_York", "Etc/GMT+5"),
    ],
    [
        (["2025-11-02T01:30", 1], "2025-11-02 06:30"),
        (["2025-01-02T12:00", 0], "2025-01-02 17:00"),
        (["2025-11-02T01:30", 0], "2025-11-02 05:30"),
        (["2024-07-04T23:30", 1], "2024-07-05 03:30"),
    ],
)

case(
    22,
    "Short trial",
    1,
    "Calculate elapsed hours between New York midnight on the given ISO date and the next local midnight. Some trials run longer or shorter than expected.",
    "Distinguish civil and elapsed time.",
    "Create both boundaries in local time, then subtract timestamps. Direct subtraction with identical tzinfo uses wall time.",
    "How would half-hour DST shifts affect the result type?",
    ZONE,
    """def hours(start, end):
    return (end.timestamp() - start.timestamp()) / 3600
---
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

def run(day):
    start = datetime.fromisoformat(day).replace(tzinfo=ZoneInfo('America/New_York'))
    return hours(start, start + timedelta(days=1))""",
    [
        ("end.timestamp() - start.timestamp()", "(end - start).total_seconds()"),
        ("/ 3600", "/ 3600 if start.month != 11 else 24"),
        ("end.timestamp() - start.timestamp()", "start.timestamp() - end.timestamp() + 172800"),
    ],
    [("2025-03-09", 23), ("2025-02-01", 24), ("2025-11-02", 25), ("2024-03-10", 23)],
)

case(
    23,
    "Double-counted midnight",
    0,
    "Consecutive audit windows count the same record. Given [start, end, timestamps] count events from start inclusive to end exclusive. Duplicates count separately.",
    "Which window owns a shared boundary?",
    "Use half-open intervals so adjacent reports partition events without gaps or overlap.",
    "How would you index this filter?",
    "https://www.postgresql.org/docs/current/rangetypes.html",
    """def inside(t, start, end):
    return start <= t < end
---
def run(window):
    start, end, times = window
    return sum(inside(t, start, end) for t in times)""",
    [("t < end", "t <= end"), ("start <=", "start <"), ("in times", "in set(times)")],
    [([0, 5, [0, 5]], 1), ([1, 4, [0, 2, 3]], 2), ([3, 6, [3, 3, 4, 6]], 3), ([4, 4, [4]], 0)],
)

case(
    24,
    "Clock correction",
    1,
    "The exam timer jumps when a laptop syncs its clock. Input is [duration seconds, nonempty list of [wall, monotonic] seconds]. Return remaining time at each sample, never below zero.",
    "Which clock measures elapsed time?",
    "Subtract the initial monotonic reading. Wall time can jump in both directions.",
    "How would you restore the timer after restarting the process?",
    "https://docs.python.org/3/library/time.html#time.monotonic",
    """def reading(sample):
    wall, monotonic = sample
    return monotonic
---
def run(data):
    duration, samples = data
    start = reading(samples[0])
    return [max(0, duration - (reading(s) - start)) for s in samples]""",
    [
        ("return monotonic", "return wall"),
        ("max(0, duration - (reading(s) - start))", "duration - (reading(s) - start)"),
        ("start = reading(samples[0])", "start = 0"),
    ],
    [
        ([10, [[20, 2], [10, 5]]], [10, 7]),
        ([5, [[1, 0], [3, 2]]], [5, 3]),
        ([3, [[10, 8], [80, 12]]], [3, 0]),
        ([0, [[0, 2]]], [0]),
    ],
)

case(
    25,
    "February drift",
    1,
    "Subscriptions drift to the 28th. Given [ISO start date, count], return that many subsequent monthly dates. Use the original day whenever possible, otherwise the last day of that month.",
    "Keep the original anchor across short months.",
    "Advance the year/month independently of the clamped date. Reapply the anchor against the target calendar each time.",
    "How would an explicit last-day plan differ?",
    "https://docs.python.org/3/library/calendar.html#calendar.monthrange",
    """import calendar

def invoice_day(year, month, anchor, previous):
    return min(anchor, calendar.monthrange(year, month)[1])
---
from datetime import date

def run(data):
    start, count = data
    current = date.fromisoformat(start)
    anchor = current.day
    dates = []
    for _ in range(count):
        month = current.month % 12 + 1
        year = current.year + (month == 1)
        current = date(year, month, invoice_day(year, month, anchor, current.day))
        dates.append(current.isoformat())
    return dates""",
    [
        ("min(anchor", "min(previous"),
        ("min(anchor, calendar.monthrange(year, month)[1])", "calendar.monthrange(year, month)[1]"),
        ("min(anchor, calendar.monthrange(year, month)[1])", "min(anchor, 28)"),
    ],
    [
        (["2024-01-31", 2], ["2024-02-29", "2024-03-31"]),
        (["2024-04-12", 1], ["2024-05-12"]),
        (["2024-12-30", 2], ["2025-01-30", "2025-02-28"]),
        (["2025-05-01", 0], []),
    ],
)

case(
    26,
    "Retry storm",
    0,
    "An order client retries invalid requests. Return how many responses it consumes from a status list. Retry only 429 or 5xx, at most three total attempts. Stop on any other status.",
    "Classify failures before spending another attempt.",
    "Retry transient failures within a budget. A permanent error requires a different request.",
    "How would you respect Retry-After without synchronizing every client?",
    RETRY,
    """def retryable(status):
    return status == 429 or 500 <= status < 600
---
def run(responses):
    attempts = 0
    for status in responses[:3]:
        attempts += 1
        if not retryable(status):
            break
    return attempts""",
    [
        ("status == 429 or 500 <= status < 600", "status >= 400"),
        ("status == 429 or ", ""),
        ("responses[:3]", "responses"),
    ],
    [([400, 200], 1), ([503, 200], 2), ([429, 500, 500, 200], 3), ([], 0)],
)

case(
    27,
    "Checkout misses its deadline",
    1,
    "Input is [total milliseconds, planned attempt cap, elapsed costs]. Before each attempt record its allowed timeout. Deduct actual elapsed cost including overhead. Never start on an exhausted budget.",
    "What survives across attempts?",
    "Take the minimum of remaining time and the per-call cap. Stop as soon as the shared deadline is reached.",
    "How would nested clients propagate this deadline?",
    RETRY,
    """def allowance(total, remaining, cap):
    return min(remaining, cap)
---
def run(data):
    total, cap, costs = data
    remaining = total
    limits = []
    for cost in costs:
        if remaining <= 0:
            break
        limits.append(allowance(total, remaining, cap))
        remaining -= cost
    return limits""",
    [
        ("min(remaining, cap)", "min(total, cap)"),
        ("min(remaining, cap)", "remaining"),
        ("remaining <= 0", "remaining < 0"),
    ],
    [([9, 6, [5, 5]], [6, 4]), ([3, 10, [1]], [3]), ([6, 4, [4, 2, 1]], [4, 2]), ([0, 4, [1]], [])],
)

case(
    28,
    "Shutdown loses jobs",
    2,
    "Replay string job IDs, tick and stop. A tick processes one waiting job FIFO. Stop permanently closes intake but accepted jobs must drain. Return processing order after a final drain.",
    "Separate closing intake from cancelling accepted work.",
    "Stop admission at the first stop while retaining the queue. Service pending jobs even after shutdown begins.",
    "What if processing a job fails while draining?",
    TASK,
    """def shutdown(waiting):
    return False
---
from collections import deque

def run(events):
    accepting = True
    waiting, done = deque(), []
    for event in events:
        if event == 'stop':
            accepting = shutdown(waiting)
        elif event == 'tick':
            if waiting:
                done.append(waiting.popleft())
        elif accepting:
            waiting.append(event)
    return done + list(waiting)""",
    [
        ("return False", "waiting.clear()\n    return False"),
        ("return False", "return True"),
        ("waiting.popleft()", "waiting.pop()"),
    ],
    [
        (["a", "stop", "b"], ["a"]),
        (["x", "tick", "stop"], ["x"]),
        (["a", "b", "tick", "stop", "c", "tick"], ["a", "b"]),
        (["stop", "x"], []),
    ],
)

case(
    29,
    "Poisoned import",
    1,
    "Each [job, failures before success] may be tried up to three times before moving to the next. Return [completed IDs, quarantined IDs] in input order. A bad job must not stall later work.",
    "Count attempts, including the initial one.",
    "Three failures exhaust all attempts. Classify that item and continue consuming the queue.",
    "What would you record in a dead-letter queue?",
    "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html",
    """def succeeds(failures):
    return failures < 3
---
def run(jobs):
    done, quarantine = [], []
    for job, failures in jobs:
        if succeeds(failures):
            done.append(job)
        else:
            quarantine.append(job)
    return [done, quarantine]""",
    [
        ("quarantine.append(job)", "quarantine.append(job)\n            break"),
        ("failures < 3", "failures <= 3"),
        ("failures < 3", "failures == 0"),
    ],
    [
        ([["x", 9], ["y", 0]], [["y"], ["x"]]),
        ([["x", 0]], [["x"], []]),
        ([["x", 3], ["y", 2]], [["y"], ["x"]]),
        ([], [[], []]),
    ],
)

case(
    30,
    "Shrinking worker pool",
    2,
    "Replay [capacity, events] where events are [start, id], [cancel, id] or [done, id]. Return accepted starts. Active IDs cannot start twice. Both terminal events release once, even if repeated.",
    "Track who owns each permit.",
    "Represent occupied permits by active IDs. Discarding an absent ID must not create capacity.",
    "How would you ensure cleanup on async cancellation?",
    "https://docs.python.org/3/library/asyncio-sync.html#asyncio.Semaphore",
    """def terminal(action):
    return action in ('done', 'cancel')
---
def run(data):
    limit, events = data
    active, accepted = set(), []
    for action, job in events:
        if terminal(action):
            active.discard(job)
        elif action == 'start' and len(active) < limit and job not in active:
            accepted.append(job)
            active.add(job)
    return accepted""",
    [
        ("('done', 'cancel')", "('done',)"),
        ("and job not in active", ""),
        ("len(active) < limit", "len(active) <= limit"),
    ],
    [
        ([1, [["start", "a"], ["cancel", "a"], ["start", "b"]]], ["a", "b"]),
        ([1, [["start", "a"], ["done", "a"], ["start", "b"]]], ["a", "b"]),
        ([2, [["start", "a"], ["start", "a"], ["start", "b"], ["start", "c"]]], ["a", "b"]),
        ([0, [["start", "a"]]], []),
    ],
)
