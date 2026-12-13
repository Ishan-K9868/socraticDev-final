"""Arena tests. Docker + Postgres acceptance tests opt in with ARENA_INTEGRATION=1."""
import json
import os
import secrets
from collections import Counter
import pytest
from src.arena import api, storage, grading
from src.arena.catalog import CASES
from src.arena.runner import ProgramError, RunnerUnavailable, command


def test_catalogue():
    assert sorted(CASES) == list(range(51))
    assert len({c.title for c in CASES.values()}) == 51
    assert Counter(c.level for c in CASES.values() if c.id) == {0: 10, 1: 25, 2: 15}
    for case in CASES.values():
        public = case.public(False)
        assert not public["hint"]
        assert "reference" not in public and "checks" not in public
        assert public["examples"] == case.checks[:2]
        assert case.reference != case.starter
        if case.id:
            assert len(public["files"]) == 3
            assert len(public["featureExamples"]) == 2
            assert case.explanation not in json.dumps(public)


def test_json_types_and_custom_checks():
    assert grading.matches([1, {"ok": True}], [1.0, {"ok": True}])
    assert not grading.matches([1, {"ok": True}], [1, {"ok": 1}])
    for invalid in ["null", "[1,2]", "[[1,NaN]]", "[[0,0]]" * 10]:
        with pytest.raises(ProgramError):
            grading.parse_tests(invalid)


def test_sandbox_boundary():
    for language in ("TypeScript", "Python"):
        args = command(language, "arena-test")
        assert {
            "--network=none",
            "--read-only",
            "--cap-drop=ALL",
            "--user=65534:65534",
            "--pids-limit=48",
        } <= set(args)
        assert "--privileged" not in args and "-v" not in args
        assert any("@sha256:" in x for x in args)


@pytest.mark.asyncio
async def test_public_grade_excludes_hidden_and_reference(monkeypatch):
    c = CASES[1]

    async def check(lang, jobs):
        assert len(jobs) == 1
        assert jobs[0]["files"] == c.starter
        assert jobs[0]["inputs"] == [x for x, y in c.checks[:2]]
        return [[{"value": y} for x, y in c.checks[:2]]]

    monkeypatch.setattr(grading, "execute", check)
    report = await grading.grade(c, dict(files=c.starter, tests="[]"), False)
    assert set(report) == {"results"}
    assert all(row["kind"].startswith("Public") for row in report["results"])
    assert not any(row["passed"] for row in report["results"][2:])


@pytest.mark.asyncio
async def test_gemini_stream(monkeypatch):
    captured = {}

    class Fake:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            pass

        def stream(self, method, url, **kwargs):
            captured.update(kwargs)
            assert method == "POST" and "generativelanguage.googleapis.com" in url
            return self

        def raise_for_status(self):
            pass

        async def aiter_lines(self):
            yield "data: " + json.dumps(
                {
                    "candidates": [
                        {
                            "content": {
                                "parts": [{"text": "private", "thought": True}, {"text": "trace "}]
                            }
                        }
                    ]
                }
            )
            yield "data: " + json.dumps(
                {"candidates": [{"content": {"parts": [{"text": "the event"}]}}]}
            )

    monkeypatch.setattr(api.httpx, "AsyncClient", Fake)
    assert "".join([x async for x in api.stream_chat("trace")]) == "trace the event"
    assert captured["json"]["contents"][0]["parts"] == [{"text": "trace"}]


@pytest.fixture
def device():
    if os.getenv("ARENA_INTEGRATION") != "1":
        pytest.skip(
            "Enable local PostgreSQL and runtime acceptance checks with ARENA_INTEGRATION=1"
        )
    key = secrets.token_hex(32)
    yield {"X-Arena-Key": key}
    with storage.db() as cur:
        cur.execute("DELETE FROM arena_attempts WHERE owner=%s", (storage.owner(key),))


def test_attempt_state_machine(client, device, monkeypatch):
    base = "/api/arena"
    s = client.post(base, headers=device, json=dict(number=1, mode="interview")).json()
    path = base + "/" + s["id"]
    assert s["deadline"] - s["started"] == 3600 and not s["challenge"]["hint"]
    assert client.get(path, headers={"X-Arena-Key": secrets.token_hex(32)}).status_code == 404
    assert client.get(path).status_code == 422
    graph = client.get(path + "/graph", headers=device)
    assert graph.status_code == 200
    assert any(e["type"] == "CALLS" for e in graph.json()["edges"])
    assert client.get(path + "/graph", headers={"X-Arena-Key": secrets.token_hex(32)}).status_code == 404
    payload = dict(revision=0, draft=s["draft"])
    assert client.put(path, headers=device, json=payload).json() == {"revision": 1}
    assert client.put(path, headers=device, json=payload).status_code == 409
    with storage.locked(storage.owner(device["X-Arena-Key"]), s["id"]) as row:
        row["deadline"] = 1
    payload["revision"] = 1
    assert client.put(path, headers=device, json=payload).status_code == 409
    assert client.post(path + "/run", headers=device, json={"revision": 1}).status_code == 409

    async def unavailable(*args):
        raise RunnerUnavailable("worker offline")

    monkeypatch.setattr(api, "grade", unavailable)
    assert client.post(path + "/submit", headers=device, json={"revision": 1}).status_code == 503
    assert not client.get(path, headers=device).json()["frozen"]

    async def done(*args):
        return {"score": 45}

    monkeypatch.setattr(api, "grade", done)
    assert (
        client.post(path + "/submit", headers=device, json={"revision": 1}).json()["report"][
            "score"
        ]
        == 45
    )
    monkeypatch.setattr(api, "grade", unavailable)
    assert (
        client.post(path + "/submit", headers=device, json={"revision": 1}).json()["report"][
            "score"
        ]
        == 45
    )
    assert client.get(base, headers=device).json()["history"][0]["score"] == 45


def test_typescript_acceptance(client, device):
    s = client.post("/api/arena", headers=device, json=dict(number=10, mode="learn")).json()
    path = "/api/arena/" + s["id"]
    draft = s["draft"]
    draft.update(files=CASES[10].reference, tests=json.dumps([[["001", "1"], ["001", "1"]]]))
    assert client.put(path, headers=device, json=dict(revision=0, draft=draft)).status_code == 200
    result = client.post(path + "/submit", headers=device, json={"revision": 1})
    assert result.status_code == 200, result.text[:300]
    assert result.json()["report"]["score"] == 100
