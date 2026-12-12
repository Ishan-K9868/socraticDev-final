"""Run from backend with ARENA_RUNNER=docker .venv/bin/python -m src.arena.verify."""
import asyncio
from . import CASES
from .features import FEATURES
from .runner import IMAGES, execute


async def verify(language):
    cases = [c for c in CASES.values() if c.language == language]
    jobs = [
        dict(files=files, inputs=[x for x, _ in c.checks])
        for c in cases
        for files in [c.reference, c.starter, *c.mutants]
    ]
    rows = await execute(language, jobs)
    errors = []
    for idx, c in enumerate(cases):
        expected = [{"value": v} for _, v in c.checks]
        reference, starter, *wrong = rows[idx * 4 : idx * 4 + 4]
        if c.id:
            for i, cell in enumerate(reference):
                if cell.pop("extra", object()) != FEATURES[c.id][2][i]:
                    errors.append((c.id, "feature", i, cell))
        for items in [starter, *wrong]:
            for cell in items:
                cell.pop("extra", None)
                cell.pop("featureError", None)
        if reference != expected:
            errors.append((c.id, "reference", reference))
        if starter[0] == expected[0] or starter[1] != expected[1]:
            errors.append((c.id, "starter", starter))
        for n, result in enumerate(wrong):
            if result == expected:
                errors.append((c.id, "surviving mutant", n))
    print(language, len(cases), "cases", len(jobs), "programs", errors, flush=True)
    return errors


async def main():
    if any(await asyncio.gather(*(verify(lang) for lang in IMAGES))):
        raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
