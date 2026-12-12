from .catalog import case

SQL = "https://www.postgresql.org/docs/current/queries-table-expressions.html"
AGG = "https://www.postgresql.org/docs/current/functions-aggregate.html"

case(
    31,
    "The missing penny",
    1,
    "Split [nonnegative integer cents, positive people count] as evenly as possible. Allocate any leftover cents to the earliest people, one each. Return shares in order.",
    "Compare the sum of the shares to the original bill.",
    "Use integer division with remainder. Each of the first remainder recipients gets one extra cent.",
    "How would you split a refund with negative amounts?",
    "https://docs.python.org/3/library/functions.html#divmod",
    """def share(base, extra, index):
    return base + (index < extra)
---
def run(data):
    total, people = data
    base, extra = divmod(total, people)
    return [share(base, extra, i) for i in range(people)]""",
    [
        ("base + (index < extra)", "base"),
        ("index < extra", "index <= extra"),
        ("base + (index < extra)", "base + (extra if index == 0 else 0)"),
    ],
    [([10, 3], [4, 3, 3]), ([6, 2], [3, 3]), ([2, 4], [1, 1, 0, 0]), ([0, 1], [0])],
)

case(
    32,
    "Inflated sales",
    2,
    "A sales report counts payments repeatedly. Each order has [payments, refunds] as two lists of positive cents. Return net sales across orders. Equal values still represent different transactions. Either list may be empty.",
    "Count each side before combining the two.",
    "Joining both child collections creates a product. Aggregate independently per order before subtracting.",
    "How would you rewrite this as a SQL query?",
    SQL,
    """def net(payments, refunds):
    return sum(payments) - sum(refunds)
---
def run(orders):
    return sum(net(*order) for order in orders)""",
    [
        ("sum(payments) - sum(refunds)", "sum(p - r for p in payments for r in (refunds or [0]))"),
        ("sum(payments)", "sum(set(payments))"),
        ("sum(refunds)", "sum(set(refunds))"),
    ],
    [([[[5, 7], [2]]], 10), ([[[3], []]], 3), ([[[6, 6], [1, 1]], [[], [2]]], 8), ([], 0)],
)

case(
    33,
    "Conversion looks too good",
    1,
    "Each cohort reports [purchases, visits]. Return the overall rate as whole basis points (100% = 10000), rounded down. Return zero with no visits.",
    "Should a cohort of one have the same influence as a cohort of a thousand?",
    "Aggregate counts before dividing. Use integer arithmetic to avoid floating-point rounding.",
    "When could the combined trend reverse both subgroup trends?",
    AGG,
    """def rate(rows):
    return 10000 * sum(p for p,v in rows) // sum(v for p,v in rows)
---
def run(cohorts):
    rows = [row for row in cohorts if row[1]]
    return rate(rows) if rows else 0""",
    [
        (
            "10000 * sum(p for p,v in rows) // sum(v for p,v in rows)",
            "sum(10000*p//v for p,v in rows)//len(rows)",
        ),
        (
            "10000 * sum(p for p,v in rows) // sum(v for p,v in rows)",
            "round(10000*sum(p for p,v in rows)/sum(v for p,v in rows))",
        ),
        ("if row[1]", "if row[0]"),
    ],
    [([[1, 1], [0, 9]], 1000), ([[1, 2]], 5000), ([[0, 0], [2, 3]], 6666), ([], 0)],
)

case(
    34,
    "Stores disappear from reports",
    1,
    "Input is [listed store names, stock rows of [store, active, units]]. Return active unit totals for every listed store, including those without active records. Ignore unlisted stores.",
    "Which side of the join must survive?",
    "Seed all listed stores before applying the active predicate. Filtering after an outer join can eliminate unmatched parents.",
    "Where should the active condition go in SQL?",
    SQL,
    """def summarize(stores, totals):
    return {s: totals.get(s, 0) for s in stores}
---
def run(data):
    stores, rows = data
    totals = {}
    for store, active, units in rows:
        if active:
            totals[store] = totals.get(store, 0) + units
    return summarize(stores, totals)""",
    [
        ("for s in stores", "for s in stores if s in totals"),
        ("for s in stores", "for s in set(stores) | set(totals)"),
        ("if active:", "if True:"),
    ],
    [
        ([["a", "b"], [["a", True, 1]]], {"a": 1, "b": 0}),
        ([["x"], [["x", True, 5]]], {"x": 5}),
        ([["a"], [["b", True, 5], ["a", False, 9]]], {"a": 0}),
        ([[], []], {}),
    ],
)

case(
    35,
    "Zero is a reading",
    0,
    "Sensor averages are biased upward. Ignore null, include zero and negatives. Return the mathematical floor of the mean, or null if nothing was measured.",
    "Missing and zero describe different states.",
    "Filter only null. Floor division rounds toward negative infinity.",
    "How do you merge two shards of sensor data?",
    AGG,
    """def readings(values):
    return [v for v in values if v is not None]
---
def run(values):
    valid = readings(values)
    return sum(valid) // len(valid) if valid else None""",
    [
        ("v is not None", "v"),
        ("v is not None", "v is not None and v >= 0"),
        ("else None", "else 0"),
    ],
    [([0, 10, None], 5), ([4, 6], 5), ([None], None), ([-1, 0], -1)],
)

case(
    36,
    "Broken address book",
    1,
    "Parse valid comma-separated records to arrays of string fields. Fields can contain quoted commas, line breaks, double quotes and trailing empty cells. Preserve whitespace.",
    "Look for a format-aware standard library reader.",
    "Parse a record stream with csv.reader. Splitting into lines first loses embedded newlines.",
    "What would you do with a malformed record in a large upload?",
    "https://docs.python.org/3/library/csv.html",
    """import csv

def records(stream):
    return list(csv.reader(stream))
---
from io import StringIO

def run(text):
    return records(StringIO(text, newline=''))""",
    [
        ("list(csv.reader(stream))", "[line.rstrip().split(',') for line in stream]"),
        ("csv.reader(stream)", "csv.reader(stream.read().splitlines())"),
        ("csv.reader(stream)", "csv.reader(stream, skipinitialspace=True)"),
    ],
    [
        ('a,"b,c"', [["a", "b,c"]]),
        ("a,b\nc,d", [["a", "b"], ["c", "d"]]),
        ('"a\nb", c,"d""e",', [["a\nb", " c", 'd"e', ""]]),
        ("", []),
    ],
)

case(
    37,
    "Broken emoji in live logs",
    2,
    "Input contains chunks of UTF-8 bytes as arrays of integers. The combined stream is valid. Return decoded text after every chunk as an array of newly available fragments, including empty fragments.",
    "Multibyte characters can span reads.",
    "Keep one incremental decoder across the stream. Publish only completed characters on each chunk.",
    "How would you handle an incomplete final code point?",
    "https://docs.python.org/3/library/codecs.html#incrementaldecoder-objects",
    """def consume(decoder, block):
    return decoder.decode(block)
---
import codecs

def run(chunks):
    decoder = codecs.getincrementaldecoder('utf-8')()
    return [consume(decoder, bytes(chunk)) for chunk in chunks]""",
    [
        ("decoder.decode(block)", "block.decode('utf-8','replace')"),
        ("decoder.decode(block)", "block.decode('utf-8','ignore')"),
        ("for chunk in chunks", "for chunk in chunks if chunk"),
    ],
    [
        ([[195], [169]], ["", "é"]),
        ([[97], [98]], ["a", "b"]),
        ([[240, 159], [], [152, 128, 97]], ["", "", "😀a"]),
        ([], []),
    ],
)

case(
    38,
    "Duplicate contacts",
    1,
    "Count distinct display names. Treat canonically equivalent Unicode strings as equal, but preserve case, spaces and compatibility distinctions such as ① versus 1.",
    "Which normalization form avoids compatibility folding?",
    "Use canonical composition or decomposition. Compatibility normalization and case folding merge distinct names.",
    "How would you migrate an existing name index?",
    "https://unicode.org/reports/tr15/",
    """export function canonical(name: string) {
  return name.normalize('NFC')
}
---
export function run(names: string[]) {
  return new Set(names.map(canonical)).size
}""",
    [
        ("name.normalize('NFC')", "name"),
        ("'NFC'", "'NFKC'"),
        ("name.normalize", "name.toLowerCase().normalize"),
    ],
    [(["é", "e\u0301"], 1), (["alice", "bob"], 2), (["①", "1", "a", "A"], 4), ([], 0)],
)

case(
    39,
    "A feature flag stuck on",
    0,
    "Parse a list of config strings or nulls. Trim and ignore case. Only true and 1 enable, false and 0 disable. Unknown or absent settings return null.",
    "Strings are truthy even when they spell false.",
    "Parse the known vocabulary explicitly. Missing values leave room for inherited defaults.",
    "How would you surface invalid settings at startup?",
    "https://nodejs.org/api/environment_variables.html",
    """export function parse(raw: string|null) {
  const key = raw?.trim().toLowerCase()
  if (key === 'true' || key === '1') return true
  if (key === 'false' || key === '0') return false
  return null
}
---
export function run(flags: (string|null)[]) {
  return flags.map(parse)
}""",
    [
        ("return false", "return Boolean(raw)"),
        ("return null", "return false"),
        ("trim().toLowerCase()", "toLowerCase()"),
    ],
    [
        (["false", "0"], [False, False]),
        (["true", "1"], [True, True]),
        ([None, " TRUE ", "yes", ""], [None, True, None, None]),
        ([], []),
    ],
)

case(
    40,
    "Vanishing final line",
    1,
    "Given text chunks, return LF-separated lines. Preserve empty lines between delimiters. Flush a nonempty unterminated line at EOF. A trailing LF adds no phantom record.",
    "What remains in memory after the final read?",
    "Keep the incomplete tail between chunks. Flush exactly one nonempty tail at EOF.",
    "How would you cap a line’s memory usage?",
    "https://nodejs.org/api/readline.html",
    """export function finish(lines: string[], tail: string) {
  return tail.length ? [...lines,tail] : lines
}
---
export function run(chunks: string[]) {
  let tail = ''
  const lines: string[] = []
  for (const chunk of chunks) {
    const parts = (tail + chunk).split('\\n')
    tail = parts.pop()!
    lines.push(...parts)
  }
  return finish(lines,tail)
}""",
    [
        ("tail.length ? [...lines,tail] : lines", "lines"),
        ("tail.length ? [...lines,tail] : lines", "[...lines,tail]"),
        ("lines.push(...parts)", "lines.push(...parts.filter(Boolean))"),
    ],
    [
        (["a\nb", "c"], ["a", "bc"]),
        (["x\n"], ["x"]),
        (["\n", "\n", "a", "b"], ["", "", "ab"]),
        ([], []),
    ],
)
