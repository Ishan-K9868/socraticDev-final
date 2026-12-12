# AI Interview Arena

Open **Learn → AI Interview Arena** or **Dojo → AI Interview Arena** at `/arena`.

Each exercise is a small deterministic repository simulation. Repair the service and policy modules, implement the feature module, and capture a regression in `checks.json`. Read the engineering reference and compare your patch with the sample after submitting. The library contains 38 Python and 12 TypeScript exercises. Mock loop adds a separate 20-minute Python sliding-window warm-up, then starts the chosen 60-minute repair when the learner is ready. Interview timing is enforced on the server. At expiry, submit to grade the last saved revision. Learn mode has a hint and no deadline.

## Local setup

Use the normal backend virtual environment, PostgreSQL and Docker. The API creates the additive `arena_attempts` table and owner index on first use, so the local database role needs create permission. Use a dedicated development database. From backend, pull the two immutable images and validate the fixtures.

```sh
docker compose up -d postgres
.venv/bin/python -c 'from src.arena.runner import IMAGES; print(*IMAGES.values(),sep="\n")' | xargs -n1 docker pull
ARENA_RUNNER=docker .venv/bin/python -m src.arena.verify
ARENA_RUNNER=docker .venv/bin/python -m uvicorn src.main:app --port 8002
```

Start the frontend with `npm ci` and `npm run dev` from frontend. Vite proxies the Arena API to port 8002 by default. For separate deployments set VITE_API_BASE_URL to the API origin or reverse proxy /api/arena. Refreshing an Arena route requires the same SPA fallback as /dojo.

Use GEMINI_API_KEY on the backend only. Set ARENA_FLASH_MODEL in the API process environment to an available Gemini Flash model if the default gemini-2.5-flash is unavailable. Allow HTTPS to generativelanguage.googleapis.com from the API. The chat sends the ticket, feature request, recent exchanges and optionally selected code to Google. The server never includes expected hidden outputs or its reference implementation. No key is required for tests or scoring. Chat is session-local and is disabled during the DSA warm-up. The assistant has no tools, file write access or terminal.

## Grading semantics

- The service exports run(input). The feature exports extend(data, result), receiving a separate copy of the original input and the repaired result. Use standard libraries only. Node 22 strips erasable TypeScript types without static type checking.
- Two public examples and two private examples per task exercise both functions. The controlled runner returns JSON outputs. The API or worker compares those outputs outside the sandbox. Core behavior is worth 60, the extension 25. The warm-up uses all 85 for core behavior.
- Up to five personal tests are accepted in the form `[[input,expected], ...]`. Earn 15 points for at least one new service input that fails on the starter and passes with the same expected value on both the submission and the reference. Reference and starter evaluation uses a separate container from the learner code. Follow-up notes are ungraded.
- Final submission locks the attempt and exposes the report, including counterexamples and a solution. A repeated submission returns the stored report. Database locks and version checks protect against stale writes. A worker failure releases the grading lease, and lost requests can be retried after the 105-second lease. Once an attempt expires, malformed personal test JSON is ignored so the saved repair can still be graded.
- This is practice software. A submission can inspect its own test inputs. Keep it out of high-stakes assessment workflows. Simulated interleavings do not establish production concurrency guarantees.

## Dedicated queue

On a separate worker host with the two images and a private authenticated broker/result backend, run from backend:

```sh
ARENA_RUNNER=docker .venv/bin/python -m celery -A src.arena.worker:celery_app worker -I src.arena.worker -Q arena --hostname='arena@%h' --pool=solo --loglevel=WARNING
```

Set ARENA_RUNNER=celery on the API. Keep the API free of Docker privileges. The worker and API must use the same challenge revision. The worker uses the existing Celery connection settings. Do not pass provider keys to it. Grading waits up to 75 seconds, so configure proxy timeouts accordingly. For streaming chat turn off proxy buffering. Without an explicit runner, execution fails closed.

Each execution has a disposable container, non-root UID, no network, a read-only root, a limited scratch directory, dropped capabilities, no application mounts, process limits and bounded output. The runner requests 256 MiB, one CPU and 48 PIDs. Set ENVIRONMENT=production on both processes to require a separate queue and reject workers without cgroup support. Rootless Docker without cgroups is suitable only for trusted local development. Do not expose this host as a public execution service.

Before public rollout, provision a separate hardened worker pool with a VM-grade isolation boundary, resource enforcement and egress restrictions. Verify quotas, forced termination, queue saturation, per-attempt cost, metrics and log redaction. Enforce request size and identity quotas at ingress. The current in-memory throttle is per API process. There is no production identity integration. An anonymous browser secret controls access to attempts. Clearing storage removes the ability to recover them. The latest 100 attempts are shown but older records are not automatically deleted. Define retention and deletion policy for stored code, feedback and notes before launch.

## Validation

From backend, run `ARENA_RUNNER=docker ARENA_INTEGRATION=1 .venv/bin/python -m pytest tests/unit/test_arena.py`. With ARENA_INTEGRATION unset, two checks requiring services are skipped. Repeat the TypeScript acceptance test with ARENA_RUNNER=celery to check the worker. Run `src.arena.verify` after any catalogue change. It executes reference, starter and two wrong patches for every case against the language runtimes.

For browser acceptance, start the app using a disposable development database. From the repository root run `python frontend/e2e/arena.py` with Playwright for Python and Chromium installed. It creates three test attempts. Run `npm run build` and `npx eslint src/features/arena` in frontend.

Rollback by removing the route and links, stopping the arena queue and unsetting ARENA_RUNNER. Preserve the table for in-progress attempts.
