"""Entry point inside the Python sandbox only."""
import copy
import contextlib
import importlib
import json
import sys
from pathlib import Path


def main():
    results = []
    with contextlib.redirect_stdout(sys.stderr):
        for index, job in enumerate(json.load(sys.stdin)):
            folder = Path("/tmp") / str(index)
            folder.mkdir()
            for file in ("service.py", "policy.py", "feature.py"):
                if file not in job["files"]:
                    continue
                (folder / file).write_text(job["files"][file])
            sys.path.insert(0, str(folder))
            for module in ("policy", "service", "feature"):
                sys.modules.pop(module, None)
            run = importlib.import_module("service").run
            extend = None
            if "feature.py" in job["files"]:
                extend = importlib.import_module("feature").extend
            row = []
            for item in job["inputs"]:
                try:
                    value = run(copy.deepcopy(item))
                    json.dumps(value, allow_nan=False)
                    cell = {"value": value}
                    if extend:
                        try:
                            extra = extend(item, copy.deepcopy(value))
                            json.dumps(extra, allow_nan=False)
                            cell["extra"] = extra
                        except Exception as exc:
                            cell["featureError"] = f"{type(exc).__name__}: {exc}"[:240]
                    row.append(cell)
                except Exception as exc:
                    row.append({"error": f"{type(exc).__name__}: {exc}"[:300]})
            results.append(row)
    print(json.dumps(results, allow_nan=False))


if __name__ == "__main__":
    main()
