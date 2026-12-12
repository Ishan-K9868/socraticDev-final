"""Private challenge definitions. Only the public projection goes to the client."""
from dataclasses import dataclass
from typing import Any
import re
from .features import FEATURES

TRACKS = [
    "Consistency",
    "API contracts",
    "Caching",
    "UI state",
    "Time",
    "Reliability",
    "Data integrity",
    "Parsing",
    "Algorithms",
    "Performance",
]
LEVELS = ["Intro", "Intermediate", "Advanced"]


@dataclass
class Case:
    id: int
    title: str
    level: int
    ticket: str
    hint: str
    explanation: str
    follow: str
    source: str
    checks: list[tuple[Any, Any]]
    reference: dict[str, str]
    starter: dict[str, str]
    mutants: list[dict[str, str]]

    @property
    def language(self):
        return "Python" if "service.py" in self.starter else "TypeScript"

    def summary(self):
        return dict(
            id=self.id,
            title=self.title,
            difficulty=LEVELS[self.level],
            track=TRACKS[(self.id - 1) // 5] if self.id else "Warm-up",
            language=self.language,
            ticket=self.ticket,
        )

    def public(self, learn):
        return dict(
            **self.summary(),
            files=self.starter,
            examples=self.checks[:2],
            feature=FEATURES[self.id][0] if self.id else None,
            featureExamples=FEATURES[self.id][2][:2] if self.id else [],
            follow=self.follow,
            hint=self.hint if learn else None,
        )


CASES: dict[int, Case] = {}


def case(number, title, level, ticket, hint, explanation, follow, source, code, edits, checks):
    """One correct module pair, plus explicit mutations. First mutation ships."""
    ts = "export function run(" in code
    rule, entry = code.strip().split("\n---\n")
    if ts:
        name = re.search(r"export function (\w+)", rule)[1]
        files = {
            "service.ts": "import { " + name + " } from './policy.ts'\n\n" + entry + "\n",
            "policy.ts": rule + "\n",
        }
    else:
        name = re.search(r"def (\w+)", rule)[1]
        files = {
            "service.py": f"from policy import {name}\n\n" + entry + "\n",
            "policy.py": rule + "\n",
        }

    def mutate(edit):
        old, new = edit
        if sum(v.count(old) for v in files.values()) != 1:
            raise ValueError((number, old))
        return {k: v.replace(old, new) for k, v in files.items()}

    starter, *mutants = map(mutate, edits)
    if number in CASES or len(mutants) != 2 or len(checks) < 4:
        raise ValueError(number)
    if number:
        task, body, outputs = FEATURES[number]
        if len(outputs) != len(checks):
            raise ValueError(number)
        filename = "feature.ts" if ts else "feature.py"
        signature = (
            "export function extend(data: any, result: any) {\n  "
            if ts
            else "def extend(data, result):\n    "
        )
        end = "\n}\n" if ts else "\n"
        files[filename] = signature + body + end
        starter[filename] = (
            signature
            + (
                "throw Error('Not implemented')"
                if ts
                else "raise NotImplementedError('Implement the follow-up')"
            )
            + end
        )
        for mutant in mutants:
            mutant[filename] = files[filename]
    CASES[number] = Case(
        number,
        title,
        level,
        ticket,
        hint,
        explanation,
        follow,
        source,
        checks,
        files,
        starter,
        mutants,
    )
