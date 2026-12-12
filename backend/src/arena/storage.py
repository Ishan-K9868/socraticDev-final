"""Anonymous device-owned practice sessions. Never log bearer keys or source text."""
import hashlib
import threading
import time
from contextlib import contextmanager, closing
from uuid import uuid4
import psycopg2
from fastapi import HTTPException, Header
from psycopg2.extras import Json
from ..config import settings
from .catalog import CASES

_ready = False
_lock = threading.Lock()


def owner(x_arena_key: str = Header(pattern="^[0-9a-f]{64}$")):
    return hashlib.sha256(x_arena_key.encode()).hexdigest()


@contextmanager
def db():
    global _ready
    try:
        with closing(
            psycopg2.connect(
                host=settings.postgres_host,
                port=settings.postgres_port,
                user=settings.postgres_user,
                password=settings.postgres_password,
                dbname=settings.postgres_db,
                connect_timeout=4,
            )
        ) as conn:
            if not _ready:
                with _lock:
                    if not _ready:
                        with conn, conn.cursor() as cur:
                            cur.execute(
                                """CREATE TABLE IF NOT EXISTS arena_attempts (
                                id text PRIMARY KEY, owner text NOT NULL, state jsonb NOT NULL,
                                created timestamptz DEFAULT now())"""
                            )
                            cur.execute(
                                "CREATE INDEX IF NOT EXISTS arena_history ON arena_attempts(owner,created DESC)"
                            )
                        _ready = True
            with conn, conn.cursor() as cur:
                yield cur
    except psycopg2.Error as exc:
        raise HTTPException(503, "Arena storage unavailable. Check PostgreSQL.") from exc


def history(key):
    with db() as cur:
        cur.execute(
            """SELECT state - 'draft' - 'report' - 'lease' ||
                     jsonb_build_object('score',state->'report'->'score')
                     FROM arena_attempts WHERE owner=%s ORDER BY created DESC LIMIT 100""",
            (key,),
        )
        return [row[0] for row in cur]


def create(key, number, mode):
    if number not in CASES or (number == 0) != (mode == "warmup"):
        raise HTTPException(404, "Unknown challenge.")
    now = int(time.time())
    duration = {"warmup": 1200, "learn": 0, "interview": 3600}[mode]
    state = dict(
        id=uuid4().hex,
        number=number,
        mode=mode,
        started=now,
        deadline=now + duration if duration else None,
        revision=0,
        report=None,
        draft=dict(files=CASES[number].starter, tests="[]", notes=""),
    )
    with db() as cur:
        cur.execute(
            "INSERT INTO arena_attempts(id,owner,state) VALUES(%s,%s,%s)",
            (state["id"], key, Json(state)),
        )
    return state


@contextmanager
def locked(key, attempt, write=True):
    with db() as cur:
        cur.execute(
            "SELECT state FROM arena_attempts WHERE id=%s AND owner=%s FOR UPDATE", (attempt, key)
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(404, "Attempt not found on this device.")
        state = row[0]
        yield state
        if write:
            cur.execute("UPDATE arena_attempts SET state=%s WHERE id=%s", (Json(state), attempt))


def read(key, attempt):
    with locked(key, attempt, False) as state:
        return state


def expired(state):
    return state["deadline"] is not None and time.time() >= state["deadline"]


def save(key, attempt, revision, draft):
    with locked(key, attempt) as state:
        if state["report"] or state.get("frozen") or expired(state):
            raise HTTPException(409, "Editing closed. Submit the last saved version.")
        if revision != state["revision"]:
            raise HTTPException(409, "Another tab changed this attempt. Reload before editing.")
        if set(draft["files"]) != set(CASES[state["number"]].starter):
            raise HTTPException(422, "Preserve the original module names.")
        state["draft"] = draft
        state["revision"] += 1
        return state["revision"]


def reserve(key, attempt, revision):
    with locked(key, attempt) as s:
        if s["report"]:
            return s, None
        if s.get("lease", 0) > time.time():
            raise HTTPException(409, "Grading in progress. Reopen this attempt shortly.")
        if s["revision"] != revision and not expired(s):
            raise HTTPException(409, "Saved version changed. Reload before submitting.")
        s.update(lease=time.time() + 105, frozen=True, job=uuid4().hex)
        return s, s["job"]


def finish(key, attempt, job, report):
    with locked(key, attempt) as s:
        if s.get("job") != job:
            raise HTTPException(409, "A newer submission is already grading.")
        s.pop("lease")
        s.pop("job")
        s.update(report=report, frozen=report is not None)
        if report:
            s["finished"] = int(time.time())
        return s
