"""Time-limited upload snapshots. Archive paths never become host paths."""
import hashlib
import os
import tempfile
import time
import zipfile
from pathlib import Path

TTL = 24 * 3600
MAX_SOURCE = 512 * 1024


def _snapshot(root: Path, project: str, token: str) -> Path:
    digest = hashlib.sha256(f"{project}\0{token}".encode()).hexdigest()
    return root / f"{digest}.preview"


def save(root, project, token, files):
    if not token:
        return
    now = time.time()
    for stale in root.glob("*.preview"):
        try:
            if now - stale.stat().st_mtime > TTL:
                stale.unlink(missing_ok=True)
        except OSError:
            pass
    with tempfile.NamedTemporaryFile(dir=root, delete=False) as tmp:
        stage = Path(tmp.name)
    try:
        with zipfile.ZipFile(
            stage, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=1
        ) as archive:
            for name, source in files:
                raw = source.encode("utf8")
                if len(raw) <= MAX_SOURCE:
                    archive.writestr(name, raw)
        os.replace(stage, _snapshot(root, project, token))
    finally:
        stage.unlink(missing_ok=True)


def read(root, project, token, name):
    if not token:
        return None
    snapshot = _snapshot(root, project, token)
    try:
        if time.time() - snapshot.stat().st_mtime > TTL:
            return None
        with zipfile.ZipFile(snapshot) as archive:
            return archive.read(name).decode("utf8")
    except (KeyError, OSError, zipfile.BadZipFile):
        return None
