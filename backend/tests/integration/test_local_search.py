"""Opt-in test. Temporarily stops the local Compose model, then starts it again."""
import io
import os
from pathlib import Path
import subprocess
import time
from uuid import uuid4
import zipfile

import httpx
import pytest

ROOT = Path(__file__).resolve().parents[3]


def compose(*args):
    return subprocess.run(
        ["docker", "compose", *args],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
        timeout=60,
    ).stdout


def wait_for(read, expected):
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        state = read()
        if state == expected:
            return
        if state == "failed":
            break
        time.sleep(0.5)
    pytest.fail(f"Expected {expected}, got {state}")


@pytest.mark.integration
@pytest.mark.skipif(
    os.getenv("EXPLORER_OUTAGE_TEST") != "1",
    reason="Requires disposable root Compose stack",
)
def test_zip_offline_search_and_recovery():
    assert "ollama" in compose("ps", "--status", "running", "--services").splitlines()
    port = compose("port", "web", "80").strip().split(":")[-1]
    source = f"# Receipt service {uuid4()}\n\ndef deduplicate(rows):\n    return list(dict.fromkeys(rows))"
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w") as bundle:
        bundle.writestr("unique.py", source)
        bundle.writestr("main.py", "from unique import deduplicate")
    with httpx.Client(
        base_url=f"http://127.0.0.1:{port}/api/", trust_env=False, timeout=30
    ) as client:

        def check_search(mode):
            result = (
                client.post(f"query/discover/{project}", json={"query": "deduplicate"})
                .raise_for_status()
                .json()
            )
            assert result["mode"] == mode
            first = result["results"][0]
            assert first["file_path"] == "unique.py" and first["start_line"] == 3
            assert (first["cosine"] is not None) == (mode == "hybrid")

        def state():
            return (
                client.get(f"query/index/{project}").raise_for_status().json()["state"]
            )

        try:
            compose("stop", "ollama")
            upload = (
                client.post(
                    "upload/project",
                    data={"project_name": "offline"},
                    files={
                        "files": ("archive.zip", archive.getvalue(), "application/zip")
                    },
                )
                .raise_for_status()
                .json()
            )
            project = upload["project_id"]
            wait_for(
                lambda: client.get("upload/status/" + upload["session_id"])
                .raise_for_status()
                .json()["status"],
                "completed",
            )
            assert client.get(f"query/index/{project}").status_code == 404
            client.headers["X-Preview-Token"] = upload["preview_token"]
            wait_for(state, "offline")
            check_search("keyword")
            graph = (
                client.post(
                    "visualization/graph",
                    json={"project_id": project, "view_mode": "file"},
                )
                .raise_for_status()
                .json()
            )
            assert any(e["type"] == "IMPORTS" for e in graph["edges"])
            assert (
                client.get(f"upload/source/{project}", params={"path": "unique.py"})
                .raise_for_status()
                .text
                == source
            )
        finally:
            compose("start", "ollama")
        client.post(f"query/index/{project}/retry").raise_for_status()
        wait_for(state, "ready")
        check_search("hybrid")
