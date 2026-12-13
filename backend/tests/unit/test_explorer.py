from io import BytesIO
from types import SimpleNamespace
from zipfile import ZipFile

import pytest

from src.arena import CASES
from src.services.draft_graph import analyze
from src.services.upload_service import UploadService, InvalidRequestError


def links(graph, kind):
    names = {n["id"]: n["label"] for n in graph["nodes"]}
    return {
        (names[e["source"]], names[e["target"]])
        for e in graph["edges"]
        if e["type"] == kind
    }


def test_tsx_calls_and_disambiguation():
    data = analyze(
        {
            "ui/Checkout.tsx": "// Café 🛒\nimport {pay as submit} from '../pay';\nexport function View(){return <b>{submit()}</b>}",
            "pay.ts": "export function pay(){}",
            "other/pay.ts": "export function pay(){}",
        }
    )
    assert not any(n.get("parse_error") for n in data["nodes"])
    assert links(data, "CALLS") == {("View", "pay")}
    assert links(data, "IMPORTS") == {("Checkout.tsx", "pay.ts")}
    targets = {e["target"] for e in data["edges"] if e["type"] == "CALLS"}
    assert [n["file_path"] for n in data["nodes"] if n["id"] in targets] == ["pay.ts"]


def test_external_and_unresolved_are_distinct():
    data = analyze(
        {
            "app.ts": "import react from 'react';\nimport './missing';",
            "other/react.ts": "export const x=1",
        }
    )
    assert links(data, "IMPORTS") == {("app.ts", "react")}
    assert any(n.get("unresolved") == ["./missing"] for n in data["nodes"])


def test_python_relative_namespace_nested_and_recursion():
    data = analyze(
        {
            "pkg/main.py": "from . import utils as u\ndef outer():\n    def inner():\n        u.helper()\n    inner()",
            "pkg/utils.py": "def helper(): helper()",
        }
    )
    assert links(data, "IMPORTS") == {("main.py", "utils.py")}
    assert links(data, "CALLS") == {
        ("outer", "inner"),
        ("inner", "helper"),
        ("helper", "helper"),
    }


def test_draft_change_relinks_without_changing_other_attempts():
    files = {
        "app.py": "from lib import run\ndef main(): run()",
        "lib.py": "def run(): pass",
    }
    assert links(analyze(files), "CALLS")
    assert not links(analyze({**files, "lib.py": "def renamed(): pass"}), "CALLS")
    assert links(analyze(files), "CALLS")


@pytest.mark.parametrize("number", range(1, 51))
def test_arena_public_files_only(number):
    files = CASES[number].public(False)["files"]
    graph = analyze(files)
    assert {n["file_path"] for n in graph["nodes"] if n["type"] == "FILE"} == set(files)
    assert all(
        n["file_path"] in files or n["type"] == "EXTERNAL_MODULE"
        for n in graph["nodes"]
    )
    assert not any(n.get("parse_error") for n in graph["nodes"])
    assert not any("body" in n or "signature" in n for n in graph["nodes"])


def test_archive_paths():
    def upload(*paths):
        stream = BytesIO()
        with ZipFile(stream, "w") as z:
            for path in paths:
                z.writestr(path, "pass")
        return UploadService()._source_entries(
            [SimpleNamespace(filename="project.zip", file=stream)]
        )

    assert upload("a/index.ts", "b/index.ts", "node_modules/a.ts", "a.md") == [
        ("a/index.ts", "pass"),
        ("b/index.ts", "pass"),
    ]
    with pytest.raises(InvalidRequestError):
        upload("../bad.py")
    with pytest.raises(InvalidRequestError):
        upload("app.py", "./app.py")


def test_callback_and_shadowed_parameter():
    files = {
        "app.ts": "import { clean } from './lib';\nfunction f(xs:string[]){return xs.map(clean)}\nfunction g(clean:any){clean()}",
        "lib.ts": "export function clean(){}",
    }
    graph = analyze(files)
    assert ("f", "clean") in links(graph, "USES")
    assert not links(graph, "CALLS")


def test_source_previews_are_exact_scoped_and_expiring(tmp_path, monkeypatch):
    from src.services import source_preview as preview

    preview.save(
        tmp_path,
        "project",
        "secret",
        [
            ("src/index.ts", "const title = '☀'"),
            ("other/index.ts", ""),
            ("big.py", "." * (preview.MAX_SOURCE + 1)),
        ],
    )
    assert (
        preview.read(tmp_path, "project", "secret", "src/index.ts")
        == "const title = '☀'"
    )
    assert preview.read(tmp_path, "project", "secret", "other/index.ts") == ""
    assert preview.read(tmp_path, "project", "secret", "big.py") is None
    assert preview.read(tmp_path, "project", "secret", "../src/index.ts") is None
    assert preview.read(tmp_path, "project", "wrong", "src/index.ts") is None
    assert preview.read(tmp_path, "other", "secret", "src/index.ts") is None
    later = preview.time.time() + preview.TTL + 1
    monkeypatch.setattr(preview.time, "time", lambda: later)
    assert preview.read(tmp_path, "project", "secret", "src/index.ts") is None


def test_jsx_text_and_malformed_source():
    nodes = analyze(
        {
            "view.tsx": "export function View(){return <div>Files & folders</div>}",
            "bad.tsx": "function broken( {",
        }
    )["nodes"]
    assert [n["file_path"] for n in nodes if n.get("parse_error")] == ["bad.tsx"]


def test_python_monorepo():
    files = {
        "backend/src/__init__.py": "",
        "backend/src/app.py": "from src.lib import helper\ndef run(): helper()",
        "backend/src/lib.py": "def helper(): pass",
    }
    assert links(analyze(files), "CALLS") == {("run", "helper")}


def test_typescript_type_only_star_export_does_not_hide_other_errors():
    from src.services.code_parser import CodeParserService
    parser = CodeParserService()
    valid = "export type * from './coliseumTypes';"
    assert not parser.parse_file("index.ts", valid, project_id="typescript").errors
    assert parser.parse_file("index.ts", valid + "\nconst unknown = ;", project_id="typescript").errors


def test_upload_status_is_readable_during_publication(tmp_path, monkeypatch):
    from datetime import datetime, timezone
    from pathlib import Path
    from src.models.base import UploadSession

    monkeypatch.setattr("src.services.upload_service.SESSION_STORAGE_DIR", tmp_path)
    service = UploadService()
    now = datetime.now(timezone.utc)
    session = UploadSession(
        session_id="session_1", project_id="example", status="pending",
        created_at=now, updated_at=now,
    )
    service._save_session(session)
    original = Path.replace
    observed = []

    def poll_before_replace(stage, destination):
        observed.append(service.get_upload_status("session_1").status)
        return original(stage, destination)

    monkeypatch.setattr(Path, "replace", poll_before_replace)
    session.status = "processing"
    service._save_session(session)
    assert observed == ["pending"]
    assert service.get_upload_status("session_1").status == "processing"
    assert not list(tmp_path.glob("*.tmp"))
