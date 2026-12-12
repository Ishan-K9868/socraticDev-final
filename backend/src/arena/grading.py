import json
from .runner import execute, ProgramError
from .catalog import Case
from .features import FEATURES


def matches(actual, expected):
    # Keep JSON booleans distinct from integers, and compare objects irrespective of key order.
    if type(actual) in (int, float) and type(expected) in (int, float):
        return actual == expected
    if type(actual) is not type(expected):
        return False
    if isinstance(expected, list):
        return len(actual) == len(expected) and all(matches(a, b) for a, b in zip(actual, expected))
    if isinstance(expected, dict):
        return actual.keys() == expected.keys() and all(
            matches(actual[k], v) for k, v in expected.items()
        )
    return actual == expected


def parse_tests(text):
    try:
        data = json.loads(text or "[]")
        if (
            not isinstance(data, list)
            or len(data) > 5
            or any(not isinstance(x, list) or len(x) != 2 for x in data)
        ):
            raise ValueError
        encoded = json.dumps(data, allow_nan=False, ensure_ascii=False).encode()
        if b"\\u0000" in encoded:
            raise ValueError
        return data
    except (ValueError, RecursionError):
        raise ProgramError("Use up to five JSON pairs, for example [[input, expected]].")


async def grade(case: Case, draft, final):
    custom = parse_tests(draft["tests"])
    official = case.checks if final else case.checks[:2]
    tests = [*official, *custom]
    inputs = [x for x, _ in tests]
    try:
        (rows,) = await execute(case.language, [dict(files=draft["files"], inputs=inputs)])
    except ProgramError as exc:
        if not final:
            raise
        rows = [{"error": str(exc).replace(chr(0), "")} for _ in tests]
    results = []
    features = []
    for i, ((item, expected), row) in enumerate(zip(tests, rows)):
        kind = "Personal" if i >= len(official) else ("Public" if i < 2 else "Hidden")
        results.append(
            dict(
                kind=kind,
                passed="value" in row and matches(row["value"], expected),
                input=item,
                expected=expected,
                value=row.get("value"),
                error=row.get("error"),
            )
        )
        if case.id and i < len(official):
            target = FEATURES[case.id][2][i]
            features.append(
                dict(
                    kind=kind + " feature",
                    passed="extra" in row and matches(row["extra"], target),
                    input=item,
                    expected=target,
                    value=row.get("extra"),
                    error=row.get("featureError") or row.get("error"),
                )
            )
    results.extend(features)
    report = dict(results=results)
    if not final:
        return report

    # Student test data never shares a process with their code during oracle evaluation.
    regression = False
    if custom:
        args = [x for x, _ in custom]
        fixed, broken = await execute(
            case.language, [dict(files=f, inputs=args) for f in (case.reference, case.starter)]
        )
        for (x, y), ok, bad, row in zip(custom, fixed, broken, results[len(official) :]):
            if (
                row["passed"]
                and "value" in ok
                and matches(ok["value"], y)
                and ("value" not in bad or not matches(bad["value"], y))
                and not any(matches(x, known) for known, _ in official)
            ):
                regression = True
    core = sum(r["passed"] for r in results[: len(official)])
    score = (
        round(
            ((60 if features else 85) * core + 25 * sum(r["passed"] for r in features))
            / len(official)
        )
        + 15 * regression
    )
    return dict(
        **report,
        score=score,
        regression=regression,
        reference=case.reference,
        explanation=case.explanation,
        source=case.source
    )
