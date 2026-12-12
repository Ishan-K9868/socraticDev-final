"""Run only on the dedicated arena queue. No access to the API host is required."""
import asyncio
from ..celery_app import celery_app
from . import CASES
from .grading import grade
from .runner import ProgramError, RunnerUnavailable


@celery_app.task(name="arena.grade", ignore_result=False)
def evaluate_submission(number, draft, final):
    try:
        return {"report": asyncio.run(grade(CASES[number], draft, final))}
    except ProgramError as exc:
        return {"program": str(exc)}
    except RunnerUnavailable as exc:
        return {"unavailable": str(exc)}


def enqueue(number, draft, final):
    try:
        result = evaluate_submission.apply_async(
            args=(number, draft, final),
            queue="arena",
            expires=30,
            retry=False,
            argsrepr="(arena submission)",
        )
        response = result.get(timeout=75)
        result.forget()
    except Exception as exc:
        raise RunnerUnavailable("The grading worker is unavailable. Please retry.") from exc
    if "program" in response:
        raise ProgramError(response["program"])
    if "unavailable" in response:
        raise RunnerUnavailable(response["unavailable"])
    return response["report"]
