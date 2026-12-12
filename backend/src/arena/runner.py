"""Disposable JSON-in/JSON-out sandboxes. Never interpolate submissions into commands."""
import asyncio
import json
import os
import uuid
import subprocess
from functools import lru_cache
from ..config import settings
from pathlib import Path

IMAGES = {
    "Python": "python@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016",
    "TypeScript": "node@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070",
}
_LIMIT = 128 * 1024
_slots = asyncio.Semaphore(2)


class RunnerUnavailable(Exception):
    """Infrastructure fault. Leave the attempt open."""


class ProgramError(Exception):
    """Candidate program did not produce a valid result."""


@lru_cache(maxsize=1)
def require_limits():
    if settings.environment.lower() in ("development", "test", "local"):
        return
    try:
        info = subprocess.check_output(
            ["docker", "info", "--format", "{{json .}}"], timeout=5, stderr=subprocess.DEVNULL
        )
        details = json.loads(info)
        if details.get("CgroupDriver") not in ("systemd", "cgroupfs") or not all(
            details.get(k) for k in ("MemoryLimit", "CpuCfsQuota", "PidsLimit")
        ):
            raise RunnerUnavailable(
                "A worker with enforced CPU, memory and PID limits is required."
            )
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        raise RunnerUnavailable("Could not verify runner limits.") from exc


def command(language, name):
    python = language == "Python"
    script = Path(__file__).with_name("driver.py" if python else "driver.mjs").read_text()
    runtime = (
        ["python", "-I", "-B", "-c"]
        if python
        else [
            "node",
            "--no-warnings",
            "--disable-wasm-trap-handler",
            "--max-old-space-size=96",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
        ]
    )
    return [
        "docker",
        "run",
        "--pull=never",
        "-i",
        "--rm",
        "--name",
        name,
        "--log-driver=none",
        "--network=none",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--user=65534:65534",
        "--memory=256m",
        "--memory-swap=256m",
        "--cpus=1",
        "--pids-limit=48",
        "--ulimit=nproc=48:48",
        "--ulimit=cpu=5:5",
        "--ulimit=nofile=96:96",
        "--ulimit=fsize=1048576:1048576",
        "--ulimit=core=0:0",
        "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=4m,mode=1777",
        "--workdir=/tmp",
        IMAGES[language],
        "sh",
        "-c",
        'ulimit -v 1048576 && exec "$@"',
        "sandbox",
        *runtime,
        script,
    ]


async def bounded(stream):
    buf = bytearray()
    while chunk := await stream.read(8192):
        buf.extend(chunk)
        if len(buf) > _LIMIT:
            raise ProgramError("Output exceeds 128 KiB. Reduce logging or result size.")
    return bytes(buf)


async def execute(language, jobs):
    # Only curated fixtures may share a batch. Never batch submissions with trusted code.
    if os.getenv("ARENA_RUNNER") != "docker":
        raise RunnerUnavailable("Enable the isolated Arena runner to execute code.")
    await asyncio.to_thread(require_limits)
    if _slots.locked():
        raise RunnerUnavailable("Both runners are busy. Try again shortly.")
    async with _slots:
        name = "arena-" + uuid.uuid4().hex
        try:
            proc = await asyncio.create_subprocess_exec(
                *command(language, name),
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
        except OSError as exc:
            raise RunnerUnavailable("Docker CLI unavailable.") from exc

        async def communicate():
            proc.stdin.write(json.dumps(jobs).encode())
            proc.stdin.close()
            return await asyncio.gather(bounded(proc.stdout), bounded(proc.stderr), proc.wait())

        try:
            stdout, stderr, status = await asyncio.wait_for(communicate(), timeout=25)
        except asyncio.TimeoutError as exc:
            raise RunnerUnavailable("Run timed out. Check for an infinite loop and retry.") from exc
        finally:
            if proc.returncode is None:
                proc.kill()
                cleanup = await asyncio.create_subprocess_exec(
                    "docker",
                    "rm",
                    "-f",
                    name,
                    stdout=asyncio.subprocess.DEVNULL,
                    stderr=asyncio.subprocess.DEVNULL,
                )
                await asyncio.wait_for(cleanup.wait(), timeout=10)
                # Drain pipes left open by cancellation or an output-limit error.
                await asyncio.gather(
                    proc.stdout.read(), proc.stderr.read(), proc.wait(), return_exceptions=True
                )
        if status in (125, 126, 127):
            raise RunnerUnavailable(
                "Container launch failed. Check Docker and the pinned runtime images."
            )
        if status:
            raise ProgramError(
                stderr.decode(errors="replace")[-1400:] or "Process or resource limit reached."
            )
        try:
            rows = json.loads(stdout)
            if not isinstance(rows, list) or len(rows) != len(jobs):
                raise ValueError
            for row, job in zip(rows, jobs):
                if not isinstance(row, list) or len(row) != len(job["inputs"]):
                    raise ValueError
                for cell in row:
                    if not isinstance(cell, dict) or not (
                        "value" in cell or isinstance(cell.get("error"), str)
                    ):
                        raise ValueError
                    for key in ("error", "featureError"):
                        if key in cell and not isinstance(cell[key], str):
                            raise ValueError
            encoded = json.dumps(rows, allow_nan=False, ensure_ascii=False).encode()
            if b"\\u0000" in encoded:
                raise ValueError
            return rows
        except (ValueError, RecursionError, UnicodeError) as exc:
            raise ProgramError("Invalid output. Return JSON values from run().") from exc
