"""Use deterministic vectors for ranking, with a separate real-model browser test."""
import time
import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient
from src.main import app
from src.api import query
from src.services import code_index as search
from src.services.code_index import CodeIndex, LocalModel, digest, DIM, chunks


class FakeModel:
    revision_id = "r1"
    unavailable = False

    def __init__(self):
        self.calls = []

    def revision(self):
        if self.unavailable:
            raise OSError("offline")
        return self.revision_id

    def embed(self, docs, timeout=90):
        self.calls.append(docs)
        matrix = np.zeros((len(docs), DIM), dtype="<f4")
        for vector, doc in zip(matrix, docs):
            vector[
                0 if any(term in doc for term in ["charge", "billing", "refund"]) else 1
            ] = 1
        return matrix


def stage(db, project="a", token="one", files=None):
    files = files or {
        "store.py": "def chargeCustomer(): pass",
        "other.py": "def refund(): pass",
        "unrelated.ts": "const cron = true",
    }
    db.stage(project, digest(token), files.items(), {path: {1} for path in files})


def finish(db):
    for _ in range(20):
        if not db.step():
            return
    pytest.fail("worker failed to drain the queue")


def test_chunks_preserve_ranges_and_split_at_declarations():
    text = "a" * 700 + "\n" + "b" * 3300 + "\n" + "\n".join(["x"] * 64)
    parts = list(chunks(text, {2}))
    assert parts[0] == (1, 1, "a" * 700)
    assert all(len(block) <= 1600 and end - first < 60 for first, end, block in parts)
    assert parts[-1][1] == 66
    assert "".join(c[2] for c in parts).replace("\n", "") == text.replace("\n", "")


def test_lexical_fallback_retry_cache_and_isolation(tmp_path, monkeypatch):
    model = FakeModel()
    db = CodeIndex(tmp_path, model)
    monkeypatch.setattr(query, "index", db)
    stage(db)
    stage(db, "b", "two", {"secret.py": "def secretCustomer(): pass"})
    model.unavailable = True
    finish(db)
    assert db.status("a", "one")["state"] == "offline"
    client = TestClient(app)
    headers = {"X-Preview-Token": "one"}
    url = "/api/query/discover/a"
    assert client.post(url, json={"query": "store"}).status_code == 404
    assert (
        client.post(
            url, json={"query": "store", "path": "store.py"}, headers=headers
        ).status_code
        == 422
    )
    assert client.get("/api/query/index/b", headers=headers).status_code == 404
    assert client.post("/api/query/index/b/retry", headers=headers).status_code == 404
    result = client.post(url, json={"query": 'customer " OR *'}, headers=headers).json()
    assert result["mode"] == "keyword"
    assert [h["file_path"] for h in result["results"]] == ["store.py"]
    assert "chargeCustomer" not in str(result)
    model.unavailable = False
    assert client.post("/api/query/index/a/retry", headers=headers).status_code == 200
    finish(db)
    assert db.status("a", "one")["done"] == 3
    assert sum(map(len, model.calls)) == 3
    # The worker can restart and reimports skip unchanged documents.
    db = CodeIndex(tmp_path, model)
    stage(db, "c", "three")
    finish(db)
    assert sum(map(len, model.calls)) == 3
    assert db.search("a", path="store.py")["results"][0]["file_path"] == "other.py"
    assert sum(map(len, model.calls)) == 3
    result = db.search("a", "billing")
    assert result["mode"] == "hybrid"
    assert {hit["file_path"] for hit in result["results"]} == {"store.py", "other.py"}
    assert db.search("a", "refund")["results"][0]["file_path"] == "other.py"
    model.unavailable = True
    assert db.search("a", "customer")["mode"] == "keyword"
    assert db.search("a", path="store.py")["mode"] == "semantic"
    db.purge("a")
    assert not db.status("a", "one")
    assert db.status("c", "three")["done"] == 3
    with db.db() as conn:
        conn.execute("UPDATE jobs SET expires=?", (time.time() - 1,))
    assert db.status("c", "three") is None
    db.purge()
    with db.db() as conn:
        for table in ["jobs", "vectors", "chunks", "words"]:
            assert not conn.execute("SELECT 1 FROM " + table).fetchone()


def test_model_changes_do_not_mix_vector_spaces(tmp_path, monkeypatch):
    monkeypatch.setattr(search, "BATCH", 1)
    db = CodeIndex(tmp_path, FakeModel())
    stage(db)
    db.step()
    db.model.revision_id = "r2"
    finish(db)
    assert db.status("a", "one")["state"] == "stale"
    stage(db, "b")
    finish(db)
    assert db.status("b", "one")["done"] == 3
    assert len(db.model.calls) == 4
    db.model.revision_id = "r3"
    assert db.search("b", "customer")["mode"] == "keyword"


@pytest.mark.parametrize("vectors", [[], [[0] * DIM], [[0.1] * 100], [[1] * DIM] * 2])
def test_bad_ollama_response_rejected(vectors, monkeypatch):
    def post(*args, **kwargs):
        return httpx.Response(
            200,
            json={"embeddings": vectors},
            request=httpx.Request("POST", "http://localhost"),
        )

    monkeypatch.setattr(httpx.Client, "post", post)
    with pytest.raises(ValueError):
        LocalModel("http://localhost").embed(["example"])


def test_long_code_uses_bounded_passages_and_precise_keyword_ranges(tmp_path):
    db = CodeIndex(tmp_path, FakeModel())
    stage(
        db,
        files={
            "long.py": "print('hi')\n" * 250 + "def reconcileBalance(): pass",
            "empty.ts": "",
            "huge.py": "x" * (search.MAX_SOURCE + 1),
        },
    )
    finish(db)
    status = db.status("a", "one")
    assert status["skipped"] == 1
    assert len(db.model.calls[0]) < status["total"]
    assert all(len(doc) < 410 for doc in db.model.calls[0])
    hit = db.search("a", "reconcile")["results"][0]
    assert hit["start_line"] <= 251 <= hit["end_line"]
    assert hit["start_line"] > 180


def test_keyword_only_skips_inference_and_matches_stems(tmp_path, monkeypatch):
    db = CodeIndex(tmp_path, FakeModel())
    monkeypatch.setattr(query, "index", db)
    stage(db, files={"work.py": "def archive(): pass"})
    finish(db)
    calls = len(db.model.calls)
    client = TestClient(app)
    result = client.post(
        "/api/query/discover/a",
        json={"query": "archives", "keyword_only": True},
        headers={"X-Preview-Token": "one"},
    ).json()
    assert result["mode"] == "keyword"
    assert result["results"][0]["file_path"] == "work.py"
    assert len(db.model.calls) == calls
    assert (
        client.post(
            "/api/query/search", json={"project_ids": ["a"], "query": "archive"}
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/query/context", json={"project_id": "a", "query": "archive"}
        ).status_code
        == 404
    )
    assert client.delete("/api/projects/a").status_code == 404


def test_exact_declaration_beats_import_with_and_without_model(tmp_path):
    db = CodeIndex(tmp_path, FakeModel())
    files = {
        "main.py": "from unique import deduplicate",
        "unique.py": "# Preserve the first entry\n\ndef deduplicate(rows):\n    return list(dict.fromkeys(rows))",
    }
    db.stage(
        "a",
        digest("one"),
        files.items(),
        {"main.py": {1}, "unique.py": {3}},
        [("deduplicate", "unique.py", 3, 4)],
    )
    stage(db, "b", "two", {"separate.py": "# deduplicate"})
    for offline in (True, False):
        db.model.unavailable = offline
        if not offline:
            finish(db)
        hits = db.search("a", "deduplicate")["results"]
        assert hits[0]["file_path"] == "unique.py"
        assert (hits[0]["start_line"], hits[0]["end_line"]) == (3, 4)
        assert db.search("b", "deduplicate")["results"][0]["file_path"] == "separate.py"
    db.purge("a")
    with db.db() as conn:
        assert not conn.execute("SELECT 1 FROM declarations").fetchone()
