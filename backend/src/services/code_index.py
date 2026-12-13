"""Local code search. The syntax graph never consumes inferred similarities."""
import hashlib
import logging
import re
import sqlite3
import threading
import time
from collections import Counter
from contextlib import contextmanager
from pathlib import Path

import httpx
import numpy as np

from ..config import settings
from .source_preview import TTL, MAX_SOURCE

log = logging.getLogger(__name__)
MODEL = "embeddinggemma"
DIM = 768
VERSION = "embeddinggemma-768-v3"
MAX_CHUNKS = 16000
BATCH = 2
STOP = set(
    "a an the is are to how does do I in my of and or where when this that what for with can which from we it".lower().split()
)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def terms(text):
    # Keep the whole identifier too, so getUserById and user both match.
    for word in re.findall(r"[^\W_]+", text):
        if len(word) > 100:
            continue
        yield word.lower()
        parts = re.split(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", word)
        if len(parts) > 1:
            yield from (p.lower() for p in parts)


def chunks(text, starts):
    """Prefer symbol boundaries, split long blocks and preserve 1-based line spans."""
    block = []
    size = 0
    first = 1
    last = 1
    for line, value in enumerate(text.splitlines(), 1):
        for offset in range(0, max(1, len(value)), 1600):
            part = value[offset : offset + 1600]
            if block and (
                size + len(part) > 1600
                or len(block) >= 60
                or (line in starts and size >= 500)
            ):
                if "".join(block).strip():
                    yield first, last, "\n".join(block)
                block = []
                size = 0
            if not block:
                first = line
            last = line
            block.append(part)
            size += len(part) + 1
    if "".join(block).strip():
        yield first, last, "\n".join(block)


NOISE = STOP | set(
    "def int str self return true false none null var class const let if else then import export from as try except new this void function public for private await async promise elif string number dict list type any static div classname className get set use props value data error".lower().split()
)


def passages(path, text, starts):
    """Group adjacent lexical chunks and summarize long code for CPU inference."""
    group = []
    size = 0
    for chunk in chunks(text, starts):
        if group and (size + len(chunk[2]) > 12000 or chunk[1] - group[0][0] >= 240):
            yield group, document(path, group)
            group = []
            size = 0
        group.append(chunk)
        size += len(chunk[2])
    if group:
        yield group, document(path, group)


def document(path, group):
    content = "\n".join(c[2] for c in group)
    if len(content) > 270:
        # Prefer declaration names and frequent domain terms over syntax noise.
        names = re.findall(
            r"\b(?:class|def|function|interface|enum|const)\s+(\w+)", content
        )
        counts = Counter(
            w for w in terms(content) if 2 < len(w) < 36 and w not in NOISE
        )
        for name in names:
            for word in terms(name):
                if word in counts:
                    counts[word] += 4
        content = (
            " ".join(word for word, _ in counts.most_common(25))[:240] or content[:240]
        )
    return f"title: {path[-100:]} | text: {content}"


class LocalModel:
    def __init__(self, url):
        self.url = url.rstrip("/")

    def revision(self):
        with httpx.Client(trust_env=False, timeout=3) as client:
            models = (
                client.get(self.url + "/api/tags").raise_for_status().json()["models"]
            )
        return next(
            m["digest"] for m in models if m["name"] in (MODEL, MODEL + ":latest")
        )

    def embed(self, texts, timeout=90):
        with httpx.Client(
            trust_env=False, timeout=httpx.Timeout(timeout, connect=2)
        ) as client:
            response = (
                client.post(
                    self.url + "/api/embed",
                    json={
                        "model": MODEL,
                        "input": texts,
                        "truncate": True,
                        "keep_alive": "10m",
                        # Bound CPU contention so queries can interleave with bulk work.
                        "options": {"num_thread": 2},
                    },
                )
                .raise_for_status()
                .json()
            )
        matrix = np.asarray(response["embeddings"], dtype="<f4")
        if matrix.shape != (len(texts), DIM) or not np.isfinite(matrix).all():
            raise ValueError("Unexpected embedding shape or values")
        norms = np.linalg.norm(matrix, axis=1, keepdims=True)
        if np.any(norms < 1e-8) or not np.isfinite(norms).all():
            raise ValueError("Invalid embedding norm")
        return matrix / norms


SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS jobs (
 project TEXT PRIMARY KEY, secret TEXT, expires REAL, state TEXT,
 revision TEXT, total INTEGER DEFAULT 0, skipped INTEGER DEFAULT 0,
 due REAL DEFAULT 0, failures INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS chunks (
 id INTEGER PRIMARY KEY, project TEXT, path TEXT, first INTEGER, last INTEGER,
 hash TEXT, pending TEXT, FOREIGN KEY(project) REFERENCES jobs(project) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS declarations (
 project TEXT, name TEXT, path TEXT, first INTEGER, last INTEGER,
 PRIMARY KEY(project, name, path, first),
 FOREIGN KEY(project) REFERENCES jobs(project) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS by_project ON chunks(project);
CREATE INDEX IF NOT EXISTS by_hash ON chunks(hash);
CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(path,body,tokenize='porter unicode61');
CREATE TRIGGER IF NOT EXISTS cleanup AFTER DELETE ON chunks BEGIN
 DELETE FROM words WHERE rowid=old.id;
END;
CREATE TABLE IF NOT EXISTS vectors (
 hash TEXT, revision TEXT, value BLOB, PRIMARY KEY(hash, revision));
"""


class CodeIndex:
    def __init__(self, root, model):
        self.path = Path(root) / (VERSION + ".sqlite3")
        self.model = model
        self.lock = threading.Lock()
        self.initialized = False

    @contextmanager
    def db(self):
        self.path.parent.mkdir(exist_ok=True, parents=True)
        conn = sqlite3.connect(self.path, timeout=10)
        try:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys=ON")
            with self.lock:
                if not self.initialized:
                    conn.executescript(SCHEMA)
                    self.initialized = True
            with conn:
                yield conn
        finally:
            conn.close()

    def stage(self, project, secret, files, starts, declarations=()):
        """Persist work before returning control to the graph. No inference here."""
        if not secret:
            return
        with self.db() as db:
            if db.execute(
                "SELECT 1 FROM jobs WHERE project=? AND expires>?",
                (project, time.time()),
            ).fetchone():
                return
        rows = []
        skipped = 0
        for path, text in files:
            if path not in starts or not text.strip() or "\x00" in text:
                continue
            if len(text.encode()) > MAX_SOURCE or len(rows) >= MAX_CHUNKS:
                skipped += 1
                continue
            title = " ".join(terms(path))
            for group, doc in passages(path, text, starts[path]):
                if len(rows) + len(group) > MAX_CHUNKS:
                    skipped += 1
                    break
                for first, last, block in group:
                    rows.append(
                        (
                            path,
                            first,
                            last,
                            digest(doc),
                            doc,
                            title,
                            " ".join(terms(block)),
                        )
                    )
        with self.db() as db:
            db.execute(
                "DELETE FROM jobs WHERE project=? AND expires<=?",
                (project, time.time()),
            )
            if not db.execute(
                """INSERT OR IGNORE INTO jobs(project,secret,expires,state,total,skipped)
              VALUES(?,?,?,?,?,?)""",
                (
                    project,
                    secret,
                    time.time() + TTL,
                    "queued" if rows else "empty",
                    len(rows),
                    skipped,
                ),
            ).rowcount:
                return
            for path, first, last, key, doc, title, body in rows:
                rid = db.execute(
                    "INSERT INTO chunks(project,path,first,last,hash,pending) VALUES(?,?,?,?,?,?)",
                    (project, path, first, last, key, doc),
                ).lastrowid
                db.execute(
                    "INSERT INTO words(rowid,path,body) VALUES(?,?,?)",
                    (rid, title, body),
                )

            # Store parser-confirmed locations only for included source ranges.
            covered = {row[0]: row[2] for row in rows}
            db.executemany(
                "INSERT OR IGNORE INTO declarations VALUES(?,?,?,?,?)",
                (
                    (project, name.casefold(), path, first, min(last, covered[path]))
                    for name, path, first, last in declarations
                    if path in covered and first and last and first <= covered[path]
                ),
            )

    def purge(self, project=None):
        with self.db() as db:
            db.execute(
                "DELETE FROM jobs WHERE expires<=? OR project=?", (time.time(), project)
            )
            db.execute(
                "DELETE FROM vectors WHERE NOT EXISTS (SELECT 1 FROM chunks c WHERE c.hash=vectors.hash)"
            )

    def status(self, project, token, retry=False):
        with self.db() as db:
            params = (project, digest(token), time.time())
            if retry:
                db.execute(
                    """UPDATE jobs SET due=0,state='queued',failures=0
                  WHERE project=? AND secret=? AND expires>? AND state='offline'""",
                    params,
                )
            job = db.execute(
                "SELECT * FROM jobs WHERE project=? AND secret=? AND expires>?", params
            ).fetchone()
            if not job:
                return None
            done = db.execute(
                """SELECT count(*) FROM chunks c JOIN vectors v ON c.hash=v.hash
                                WHERE project=? AND revision=?""",
                (project, job["revision"]),
            ).fetchone()[0]
            return dict(
                state=job["state"],
                total=job["total"],
                done=done,
                skipped=job["skipped"],
            )

    def step(self):
        """Claim one short batch. A crashed worker's lease expires automatically."""
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            now = time.time()
            job = db.execute(
                """SELECT * FROM jobs WHERE state IN ('queued','indexing','offline')
                       AND due<=? AND expires>? ORDER BY due LIMIT 1""",
                (now, now),
            ).fetchone()
            if not job:
                return False
            project = job["project"]
            db.execute(
                "UPDATE jobs SET state='indexing',due=? WHERE project=?",
                (now + 150, project),
            )
        try:
            rev = self.model.revision()
            with self.db() as db:
                if job["revision"] and job["revision"] != rev:
                    db.execute(
                        "UPDATE jobs SET state='stale' WHERE project=?", (project,)
                    )
                    return True
                db.execute("UPDATE jobs SET revision=? WHERE project=?", (rev, project))
                batch = db.execute(
                    """SELECT DISTINCT c.hash,c.pending FROM chunks c
                          LEFT JOIN vectors v ON c.hash=v.hash AND v.revision=?
                          WHERE c.project=? AND v.value IS NULL LIMIT ?""",
                    (rev, project, BATCH),
                ).fetchall()
            if batch:
                matrix = self.model.embed([row["pending"] for row in batch])
            with self.db() as db:
                if not db.execute(
                    "SELECT 1 FROM jobs WHERE project=? AND revision=?", (project, rev)
                ).fetchone():
                    return True
                if batch:
                    db.executemany(
                        "INSERT OR IGNORE INTO vectors VALUES(?,?,?)",
                        [
                            (r["hash"], rev, v.tobytes())
                            for r, v in zip(batch, matrix, strict=True)
                        ],
                    )
                ready = len(batch) < BATCH
                db.execute(
                    "UPDATE jobs SET state=?,due=?,failures=0 WHERE project=?",
                    ("ready" if ready else "indexing", time.time(), project),
                )
                if ready:
                    db.execute(
                        "UPDATE chunks SET pending=NULL WHERE project=?", (project,)
                    )
        except Exception as exc:
            log.warning("Local indexing paused (%s)", type(exc).__name__)
            delay = min(120, 5 * 2 ** min(job["failures"], 5))
            with self.db() as db:
                db.execute(
                    "UPDATE jobs SET state='offline',due=?,failures=failures+1 WHERE project=?",
                    (time.time() + delay, project),
                )
        return True

    def run(self, stop):
        cleanup = 0
        while not stop.is_set():
            try:
                if time.monotonic() >= cleanup:
                    self.purge()
                    cleanup = time.monotonic() + 900
                if self.step():
                    continue
            except Exception:
                log.exception("Local search worker paused")
            stop.wait(2)

    def search(self, project, query="", path="", limit=8, keyword_only=False):
        """Rank distinct files, with one navigable line span per result."""
        with self.db() as db:
            job = db.execute(
                "SELECT * FROM jobs WHERE project=? AND expires>?",
                (project, time.time()),
            ).fetchone()
            if not job:
                return dict(mode="expired", results=[])
            exact = (
                db.execute(
                    """SELECT path, first, last FROM declarations
                   WHERE project=? AND name=? ORDER BY path, first LIMIT 100""",
                    (project, query.strip().casefold()),
                ).fetchall()
                if query
                else []
            )
            lexical = []
            identifier = False
            words = list(dict.fromkeys(w for w in terms(query) if w not in STOP))[:24]
            if words:
                # Prefer an exact identifier phrase to isolated fragments.
                expr = " OR ".join('"' + w + '"' for w in words)
                phrase = " ".join(words)
                identifier = len(query.split()) == 1 and len(words) > 1
                if identifier:
                    expr += ' OR body:"' + phrase + '"'
                lexical = db.execute(
                    """SELECT c.path,c.first,c.last,words.body FROM words JOIN chunks c ON words.rowid=c.id
                  WHERE words MATCH ? AND c.project=? ORDER BY bm25(words,1.6,1),c.id LIMIT 100""",
                    (expr, project),
                ).fetchall()
            ready = job["state"] in ("ready", "indexing") and bool(job["revision"])
            revision = job["revision"]
        mode = "keyword"
        dense = []
        if ready and not keyword_only:
            try:
                if not path:
                    if self.model.revision() != revision:
                        raise ValueError("Model changed")
                    q = self.model.embed(
                        ["task: search result | query: " + query], timeout=12
                    )[0]
                with self.db() as db:
                    rows = db.execute(
                        """SELECT MIN(c.id),c.path,MIN(c.first) AS first,MAX(c.last) AS last,v.value FROM chunks c
                     JOIN vectors v ON c.hash=v.hash WHERE c.project=? AND v.revision=? GROUP BY c.path,c.hash ORDER BY MIN(c.id)""",
                        (project, revision),
                    ).fetchall()
                if rows:
                    matrix = np.frombuffer(
                        b"".join(row["value"] for row in rows), dtype="<f4"
                    ).reshape(-1, DIM)
                    if path:
                        own = [i for i, r in enumerate(rows) if r["path"] == path]
                        if not own:
                            return dict(mode="semantic", results=[])
                        q = matrix[own].mean(0)
                        q /= max(np.linalg.norm(q), 1e-8)
                    similarities = np.einsum("ij,j->i", matrix, q)
                    dense = [
                        (rows[i], float(similarities[i]))
                        for i in np.argsort(-similarities, kind="stable")
                        if rows[i]["path"] != path
                        and similarities[i] >= (0.58 if path else 0.25)
                    ]
                    mode = (
                        "semantic"
                        if path
                        else "hybrid"
                        if job["state"] == "ready"
                        else "partial"
                    )
            except Exception as exc:
                log.warning("Falling back to keyword search (%s)", type(exc).__name__)
        # Reciprocal rank fusion prevents incompatible BM25/cosine scales and
        # stops a long file voting repeatedly for itself.
        hits = {}
        for ranking, is_dense in (([(r, None) for r in lexical], False), (dense, True)):
            seen = set()
            for row, score in ranking:
                name = row["path"]
                if name in seen:
                    continue
                seen.add(name)
                hit = hits.setdefault(
                    name,
                    dict(
                        file_path=name,
                        start_line=row["first"],
                        end_line=row["last"],
                        score=0,
                        cosine=None,
                        keyword=False,
                    ),
                )
                hit["score"] += 1 / (10 + len(seen))
                if is_dense and not path:
                    # Preserve large cosine leads which rank position alone discards.
                    hit["score"] += 0.24 * max(0, score - 0.25)
                elif (
                    not is_dense
                    and identifier
                    and " " + phrase + " " in " " + row["body"] + " "
                ):
                    hit["score"] += 0.10
                if is_dense:
                    hit["cosine"] = round(min(score, 1.0), 3)
                    if not hit["keyword"]:
                        hit.update(start_line=row["first"], end_line=row["last"])
                else:
                    hit["keyword"] = True
                if len(seen) >= max(25, limit):
                    break
        # An exact definition beats even a short import that BM25 prefers.
        # Use the first matching declaration in each file as the jump target.
        definitions = {}
        for row in exact:
            definitions.setdefault(row["path"], row)
        for name, row in definitions.items():
            hit = hits.setdefault(name, dict(file_path=name, score=0, cosine=None))
            hit.update(start_line=row["first"], end_line=row["last"], keyword=True)
            hit["score"] += 0.6

        if not path:
            for name, hit in hits.items():
                if name in definitions:
                    continue
                # Short re-export modules and test fixtures are frequent distractors.
                if (
                    Path(name).stem in ("index", "__init__")
                    and Path(name).stem not in words
                ):
                    hit["score"] *= 0.65
                if not {"tests", "unit", "integration", "spec", "fixture"}.intersection(
                    words
                ) and re.search(
                    r"(^|/)(tests?|__tests__|fixtures)/|(^|/)test_|[.](spec|test)[.]",
                    name,
                ):
                    hit["score"] *= 0.8
        return dict(
            mode=mode, results=sorted(hits.values(), key=lambda h: -h["score"])[:limit]
        )


index = CodeIndex("upload_sessions", LocalModel(settings.ollama_url))
