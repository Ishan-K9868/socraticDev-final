from .catalog import case

AWS = "https://docs.aws.amazon.com/powertools/python/latest/utilities/idempotency/"
PG = "https://www.postgresql.org/docs/current/transaction-iso.html"
API = "https://google.aip.dev/158"
JS = "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER"

case(
    1,
    "Two receipts for one payment",
    1,
    "Billing sends duplicate receipts on redelivery. Replay [customer, payment, delivery] rows. Emit the customer once per distinct customer/payment pair, in first arrival order. Delivery IDs may change.",
    "Which fields survive a retry?",
    "The transport ID changes on retry. Claim the business key before emitting. A durable unique constraint would arbitrate concurrent workers.",
    "How would two workers safely claim the same payment if sending email can fail?",
    AWS,
    """def receipt_key(customer, payment, delivery):
    return customer, payment
---
def run(events):
    claimed = set()
    recipients = []
    for event in events:
        key = receipt_key(*event)
        if key not in claimed:
            claimed.add(key)
            recipients.append(event[0])
    return recipients""",
    [
        ("return customer, payment", "return delivery"),
        ("return customer, payment", "return customer"),
        ("return customer, payment", "return payment"),
    ],
    [
        ([["A", 1, 4], ["A", 1, 5]], ["A"]),
        ([["A", 1, 1], ["B", 2, 2]], ["A", "B"]),
        ([["a", 1, 2], ["b", 1, 3], ["a", 2, 4], ["b", 1, 8]], ["a", "b", "a"]),
        ([], []),
    ],
)

case(
    2,
    "The last seat",
    2,
    "Two agents can reserve the last seat. Replay [capacity, actions]. Each action is [hold or commit, agent, quantity]. A hold records a quote only. Commit uses its matching quote once, in commit order. Return successful agents. Quantities are positive.",
    "Whose view of stock is authoritative at commit?",
    "Quotes do not reserve inventory. Check current capacity at the commit point, accepting exact fits. Production needs an atomic conditional update.",
    "How would you expire quotes without losing confirmed seats?",
    PG,
    """def can_commit(quoted, current, requested):
    return current >= requested
---
def run(data):
    seats, actions = data
    quotes = {}
    booked = []
    for action, agent, qty in actions:
        if action == 'hold':
            quotes[agent] = (seats, qty)
        elif agent in quotes:
            snapshot, count = quotes.pop(agent)
            if can_commit(snapshot, seats, count):
                seats -= count
                booked.append(agent)
    return booked""",
    [
        ("current >=", "quoted >="),
        ("current >=", "current >"),
        ("current >= requested", "current > 0"),
    ],
    [
        ([1, [["hold", "a", 1], ["hold", "b", 1], ["commit", "a", 1], ["commit", "b", 1]]], ["a"]),
        ([3, [["hold", "b", 2], ["commit", "b", 2]]], ["b"]),
        ([3, [["hold", "x", 2], ["hold", "y", 2], ["commit", "y", 2], ["commit", "x", 2]]], ["y"]),
        ([0, []], []),
    ],
)

case(
    3,
    "The disappearing draft",
    1,
    "Two editors save over each other. Given [initial text, edits], apply [base version, replacement] only at the exact current version. Start at 0. Return [text, version] after accepted saves.",
    "What version does the client know?",
    "Compare before incrementing. Both stale and speculative future revisions must fail without consuming a version.",
    "What information would help a rejected editor reconcile the draft?",
    PG,
    """def accepts(current, base):
    return base == current
---
def run(data):
    text, edits = data
    revision = 0
    for base, replacement in edits:
        if accepts(revision, base):
            text = replacement
            revision += 1
    return [text, revision]""",
    [
        ("base == current", "base <= current"),
        ("base == current", "base >= current"),
        ("base == current", "base == 0"),
    ],
    [
        (["a", [[0, "b"], [0, "c"]]], ["b", 1]),
        (["x", [[0, "y"]]], ["y", 1]),
        (["z", [[2, "a"], [0, "b"], [1, ""]]], ["", 2]),
        (["x", [[4, "bad"]]], ["x", 0]),
    ],
)

case(
    4,
    "Ghost orders",
    2,
    "Confirmation emails escape aborted batches. Replay [operation, value] in a single transaction stream. Stage add values, publish on commit, discard on abort, ignore unfinished work. Preserve duplicates and order.",
    "When can an observer safely see staged orders?",
    "Flush the entire pending batch only on commit. Clear staging after either outcome. Use an outbox when storage and messaging cannot commit together.",
    "How would you recover from a crash immediately after the database commit?",
    "https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html",
    """def publish(pending, action):
    return pending if action == 'commit' else []
---
def run(events):
    pending, notifications = [], []
    for action, value in events:
        if action == 'add':
            pending.append(value)
        else:
            notifications.extend(publish(pending, action))
            pending = []
    return notifications""",
    [
        ("pending if action == 'commit' else []", "pending"),
        ("return pending if", "return pending[:1] if"),
        ("pending = []", "pending = pending if action == 'abort' else []"),
    ],
    [
        ([["add", 1], ["abort", 0]], []),
        ([["add", 3], ["commit", 0]], [3]),
        ([["add", 0], ["abort", 0], ["add", 2], ["add", 2], ["commit", 0], ["add", 4]], [2, 2]),
        ([["commit", 0]], []),
    ],
)

case(
    5,
    "Delivered, then pending",
    1,
    "Shipments move backwards after delayed updates. Given [parcel, nonnegative revision, state] events, return each parcel’s highest revision state. Keep the first state on ties.",
    "Can you use one watermark for every parcel?",
    "Track the maximum per parcel and use strict ordering to reject both late events and ties.",
    "How would you handle missing revisions when events are deltas?",
    "https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing",
    """def newer(previous, revision):
    return revision > previous
---
def run(events):
    versions, states = {}, {}
    for parcel, version, state in events:
        if newer(versions.get(parcel, -1), version):
            versions[parcel] = version
            states[parcel] = state
    return states""",
    [
        ("revision > previous", "revision != previous"),
        ("revision > previous", "revision >= previous"),
        ("parcel, -1", "parcel, 0"),
    ],
    [
        ([["a", 2, "done"], ["a", 1, "open"]], {"a": "done"}),
        ([["b", 1, "ok"]], {"b": "ok"}),
        ([["a", 0, "x"], ["b", 2, "y"], ["b", 2, "z"]], {"a": "x", "b": "y"}),
        ([], {}),
    ],
)

case(
    6,
    "Half an export",
    0,
    "Some exports end early. Input maps opaque tokens to [items, next token], starting at start. Follow tokens even across short or empty pages. Stop at null or before repeating a token. Return concatenated items.",
    "An empty page can still point somewhere.",
    "Progress depends on the cursor, not page length. Track visited tokens to terminate cycles.",
    "What if the upstream service expires a cursor mid-export?",
    API,
    """def advance(items, token):
    return token
---
def run(pages):
    seen, out = set(), []
    cursor = 'start'
    while cursor is not None and cursor not in seen:
        seen.add(cursor)
        items, token = pages[cursor]
        out.extend(items)
        cursor = advance(items, token)
    return out""",
    [
        ("return token", "return token if items else None"),
        ("return token", "return token or None"),
        ("out.extend(items)", "out.extend(i for i in items if i not in out)"),
    ],
    [
        ({"start": [[], "x"], "x": [[1], None]}, [1]),
        ({"start": [[2], None]}, [2]),
        ({"start": [[3], ""], "": [[3], "start"]}, [3, 3]),
        ({"start": [[], None]}, []),
    ],
)

case(
    7,
    "Missing feed entries",
    1,
    "The activity feed drops entries sharing a timestamp. Input is [unsorted [time,id] rows, last row, limit]. Return the next page strictly after last in ascending time then numeric ID order.",
    "How many fields define the order?",
    "The cursor must compare the same tuple used by sorting. Exclusivity prevents duplicates on page boundaries.",
    "How would you index a database query for this order?",
    API,
    """def beyond(row, cursor):
    return row > cursor
---
def run(data):
    rows, cursor, limit = data
    candidates = [r for r in sorted(rows) if beyond(r, cursor)]
    return candidates[:limit]""",
    [
        ("row > cursor", "row[0] > cursor[0]"),
        ("row > cursor", "row >= cursor"),
        ("row > cursor", "row[1] > cursor[1]"),
    ],
    [
        ([[[4, 2], [4, 1]], [4, 1], 1], [[4, 2]]),
        ([[[2, 2]], [1, 1], 3], [[2, 2]]),
        ([[[2, 9], [3, 1], [1, 10]], [2, 9], 2], [[3, 1]]),
        ([[], [0, 0], 1], []),
    ],
)

case(
    8,
    "Profile wipe",
    0,
    "Editing a bio erases the nickname. Apply a flat JSON patch to an existing profile. Omitted fields stay, null deletes, other values replace or add. Return the updated profile.",
    "Distinguish absence from a falsy value.",
    "Only visit fields present in the patch. Delete explicit nulls and preserve false, zero and empty strings.",
    "How would nested merge patches change the implementation?",
    "https://www.rfc-editor.org/rfc/rfc7396",
    """export function fields(profile: object, patch: object) {
  return Object.keys(patch)
}
---
export function run([profile, patch]: Record<string, unknown>[]) {
  const result = new Map(Object.entries(profile))
  for (const key of fields(profile, patch)) {
    if (patch[key] === null) result.delete(key)
    else result.set(key, patch[key])
  }
  return Object.fromEntries(result)
}""",
    [
        ("Object.keys(patch)", "Object.keys(profile)"),
        ("patch[key] === null", "!patch[key]"),
        ("result.delete(key)", "result.set(key, null)"),
    ],
    [
        ([{"name": "n", "bio": "x"}, {"bio": "b"}], {"name": "n", "bio": "b"}),
        ([{"x": 2}, {"x": None}], {}),
        ([{"x": 1}, {"x": None, "y": False, "z": ""}], {"y": False, "z": ""}),
        ([{}, {}], {}),
    ],
)

case(
    9,
    "New status, blank dashboard",
    0,
    "After a backend release, orders with unfamiliar status codes vanish. Count exact PAID and OPEN codes separately. All other strings go into OTHER. Return all three totals.",
    "An unknown enum value is still an order.",
    "Provide a catch-all bucket and avoid normalizing case unless the contract allows it.",
    "How would you detect a surge of unknown values?",
    "https://google.aip.dev/180",
    """export function bucket(code: string) {
  return ['OPEN', 'PAID'].includes(code) ? code : 'OTHER'
}
---
export function run(codes: string[]) {
  const counts: Record<string,number> = {PAID: 0, OPEN: 0, OTHER: 0}
  for (const code of codes) {
    const key = bucket(code)
    if (key) counts[key]++
  }
  return counts
}""",
    [
        (": 'OTHER'", ": ''"),
        ("includes(code) ? code", "includes(code.toUpperCase()) ? code.toUpperCase()"),
        ("code : 'OTHER'", "code : 'OPEN'"),
    ],
    [
        (["HELD"], dict(PAID=0, OPEN=0, OTHER=1)),
        (["OPEN", "PAID"], dict(PAID=1, OPEN=1, OTHER=0)),
        (["paid", "", "OPEN", "HELD"], dict(PAID=0, OPEN=1, OTHER=3)),
        ([], dict(PAID=0, OPEN=0, OTHER=0)),
    ],
)

case(
    10,
    "Two accounts become one",
    1,
    "Imported decimal account IDs collide. Deduplicate digit strings by exact spelling in first-seen order. Preserve leading zeroes and arbitrary lengths.",
    "Are identifiers quantities?",
    "Keep IDs as strings throughout the pipeline. BigInt preserves magnitude but loses formatting.",
    "What should a JSON API use for high-precision identifiers?",
    JS,
    """export function identity(raw: string) {
  return raw
}
---
export function run(ids: string[]) {
  return Array.from(new Set(ids.map(identity)))
}""",
    [
        ("return raw", "return String(Number(raw))"),
        ("return raw", "return BigInt(raw).toString()"),
        ("ids.map(identity)", "ids.map(identity).sort()"),
    ],
    [
        (["9007199254740993", "9007199254740992"], ["9007199254740993", "9007199254740992"]),
        (["1", "1"], ["1"]),
        (["3", "03", "2", "03"], ["3", "03", "2"]),
        ([], []),
    ],
)
