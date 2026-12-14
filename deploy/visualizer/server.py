"""Single-job worker. Only the API shares its Unix socket, never a Docker socket."""
import json
import os
from pathlib import Path
import resource
import signal
import socketserver
import subprocess
import tempfile
import time

HERE = Path(__file__).resolve().parent
SOCKET = Path("/ipc/visualizer.sock")
JAVA = ["java", "-XX:ActiveProcessorCount=2", "-XX:TieredStopAtLevel=1", "-Xmx192m"]
OUTPUT_LIMIT = 32768


def read(path, limit=4096):
    if not path.is_file():
        return b""
    with path.open("rb") as f:
        return f.read(limit)


def launch(directory, command, timeout, direct=False):
    """Bound compiler and debugger separately. No pipes to deadlock on heavy output."""
    with (directory / "input").open("rb") as data, \
            (directory / ("output" if direct else "log")).open("wb") as out, \
            (directory / ("error" if direct else "diagnostics")).open("wb") as err:
        with subprocess.Popen(command, cwd=directory, stdin=data, stdout=out, stderr=err,
                              start_new_session=True, env={"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8",
                                                           "HOME": str(directory)}) as process:
            try:
                return process.wait(timeout=timeout)
            finally:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass


def run(job, work):
    java = job["language"] == "java"
    trace = job.get("record_trace", True)
    limit = max(1, min(job["max_steps"], 1000))
    budget = max(100, min(job["timeout_ms"], 10000))
    code = job["code"]
    lines = code.splitlines()
    (work / "input").write_text(job.get("stdin", ""))
    (work / ("Snippet.java" if java else "main.cpp")).write_text(code)
    helper = JAVA + ["-cp", str(HERE), "Trace"]
    compile_cmd = helper + ["compile"] if java else [
        "g++", "-std=c++20", "-g", "-O0", "-fmax-errors=5", "-o", "program", "main.cpp"]
    steps = []
    start = time.monotonic()
    result = {"steps": steps, "finalOutput": "", "meta": {
        "engine": ("OpenJDK 21" + (" · JDI" if trace else "")) if java else
                  ("GCC C++20" + (" · GDB" if trace else "")),
        "limits": {"max_steps": limit, "timeout_ms": budget}, "truncated": False,
    }}

    def fail(message, kind="runtime_error"):
        result.update(error=message, error_code=kind)
        return result

    try:
        status = launch(work, compile_cmd, 15)
    except subprocess.TimeoutExpired:
        return fail("Compilation exceeded 15 seconds.", "timeout")
    if status:
        details = read(work / "diagnostics", 8192).decode(errors="replace")
        return fail(details.replace(str(work) + "/", "") or "Compilation failed. Try a smaller program.", "compile_error")
    if java:
        target = (work / "target").read_text()
        command = helper + ["trace", target, str(limit)] if trace else JAVA + ["-cp", ".", target]
    else:
        command = ["gdb", "-q", "-nx", "-batch", "-iex", "set debuginfod enabled off",
                   "-ex", f"set $limit = {limit}", "-x", str(HERE / "debugger.py"), "./program"] if trace else ["./program"]
    status = None
    try:
        status = launch(work, command, budget / 1000, direct=not trace)
    except subprocess.TimeoutExpired:
        fail("Execution timed out. Try a smaller input or turn off playback.", "timeout")
    result["meta"]["duration_ms"] = round((time.monotonic() - start) * 1000)
    output = read(work / "output", OUTPUT_LIMIT + 1)
    result["finalOutput"] = output[:OUTPUT_LIMIT].decode(errors="replace")
    clipped = len(output) > OUTPUT_LIMIT or (work / "partial").exists()
    if trace:
        previous = []
        offset = 0
        for raw in read(work / "events", 8 << 20).splitlines()[:limit]:
            try:
                step = json.loads(raw)
            except ValueError:  # Last record may be interrupted by a deadline.
                clipped = True
                break
            stack = step["callStack"]
            line = step["line"]
            source = lines[line - 1].strip()[:160] if 0 < line <= len(lines) else ""
            entering = bool(stack) and (len(stack) > len(previous) or stack[-1:] != previous[-1:] and len(stack) == len(previous))
            # A breakpoint on a return statement fires before the expression runs.
            action = "return" if "returnValue" in step else "call" if entering else "execute"
            step.update(action=action, description=f"Enter {stack[-1]}" if entering else source or f"Line {line}")
            end = min(step.pop("written"), OUTPUT_LIMIT)
            if end > offset:
                step["output"] = output[offset:end].decode(errors="replace")
                offset = end
            steps.append(step)
            previous = stack[:-1] if action == "return" else stack
        if steps and offset < len(output):
            steps[-1]["output"] = steps[-1].get("output", "") + output[offset:OUTPUT_LIMIT].decode(errors="replace")
    result["meta"]["truncated"] = clipped or status is None
    if status is None:
        return result
    stderr = read(work / "error").decode(errors="replace").strip()
    if status:
        diagnostics = read(work / "diagnostics").decode(errors="replace").strip()
        return fail(stderr or diagnostics or f"Program exited with status {status}.")
    if stderr:
        result["stderr"] = stderr
    if trace and not steps:
        return fail("No source lines recorded. Turn off playback to run the program directly.")
    return result


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(3)
        try:
            job = json.loads(self.rfile.readline(1024 * 1024))
            with tempfile.TemporaryDirectory() as directory:
                response = run(job, Path(directory))
            self.wfile.write(json.dumps(response, ensure_ascii=False).encode() + b"\n")
        except (ConnectionError, TimeoutError):
            pass


if __name__ == "__main__":
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (16 << 20, 16 << 20))
    SOCKET.unlink(missing_ok=True)
    with socketserver.UnixStreamServer(str(SOCKET), Handler) as server:
        SOCKET.chmod(0o666)
        server.serve_forever()
