# SocraticDev

Explore a codebase, step through a program, or learn system design by putting a system under load. Start at the **Learning Hub** for practice or open the **Workspace** to import your own code.

[Quick start](#quick-start) · [Features](#features) · [Development](#development) · [Troubleshooting](#troubleshooting) · [Testing](#testing) · [Architecture](#architecture) · [API contracts](#api-contracts)

## Quick start

### Windows

Install [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) with Linux containers and Docker Compose 2.20 or newer. Use Windows PowerShell 5.1 or later. The default setup builds the tools inside containers, so you can skip host installations of Python, Node.js, Java and GCC.

Double-click **start.bat** or run the following from the repository root in PowerShell.

```powershell
.\start.bat
```

Allow time for the first image downloads and build. The launcher checks the web page and the API through the same port your browser uses, then opens [Learn](http://localhost:5173/learn). Leave Docker Desktop running. Closing the terminal or browser leaves the services running.

| Command | What it does |
| --- | --- |
| `.\start.bat` | Build and start the full local stack. Run again after pulling changes. |
| `.\start.bat lite` | Start just the built web UI for browser exercises. No compiler, databases or model required. |
| `.\start.bat dev` | Start the full stack with Vite hot reload for edits in `frontend/src`. |
| `.\start.bat -NoBrowser` | Run without opening a browser. The switch also works after `lite` or `dev`. |
| `.\start.bat status` | Show running and exited services, including the model installer. |
| `.\start.bat logs` | Show the last 60 log lines per service. |
| `.\stop.bat` | Stop the local Compose project, keeping containers and volumes for the next run. |

The scripts use the root [compose.yaml](compose.yaml) project `socraticdev-local`. Stop it before switching modes or checkouts. Lite does not stop services you already started. The scripts never reset volumes, rewrite your environment files or kill processes by port. The Windows launcher does not manage a separately started Python, Celery or Vite process.

**Upgrading from the older launchers?** Close the old Vite, API and Celery terminals. If you used the old backend-only Compose stack, run `docker compose -f backend/docker-compose.yml stop` from the repository root. The root stack uses its own volumes. Old projects are not automatically migrated. Keep the old volumes if you need their data.

### macOS, Linux or manual Docker startup

Run these commands from the repository root. Windows users can use the same commands as an alternative to the batch files.

```sh
docker compose up -d --build --wait --wait-timeout 240 web
docker compose up -d model-init
docker compose ps --all
# Open http://localhost:5173/learn
# When finished
docker compose stop
```

Use `docker compose up -d --build --no-deps web` for the UI alone. For Vite, add `-f compose.yaml -f compose.dev.yaml` immediately after `docker compose` in the first command. Vite proxies requests to the API. Rebuild after changing dependencies, files outside the mounted source folder or backend code.

## Features

| Where to start | Try this | Local requirements |
| --- | --- | --- |
| [The Architect](http://localhost:5173/architect) | Start with **Hello, internet**, wire a request path, then trace a peak second. [12 guides, 36 missions and a free lab](frontend/src/features/architect/PLAN.md) | Lite. All traffic and costs are simulated. |
| [Dojo](http://localhost:5173/dojo) | Practice ten games including Code Surgery, Big O Battle, Mental Compiler and Test-Driven | Lite for browser practice. Some features load assets on demand. |
| [Code Visualizer](http://localhost:5173/visualizer) | Explore [ten languages](frontend/src/features/visualizer/README.md), run a snippet and inspect its execution | Lite for call graphs and JavaScript/TypeScript playback. Full for Python, Java and C++. |
| [Workspace](http://localhost:5173/app) | Import a folder, ZIP or public GitHub URL. Open **Graph → Search code**. [Explorer guide](backend/EXPLORER.md) | Full. Semantic search uses Ollama and EmbeddingGemma. |
| [Interview Arena](http://localhost:5173/arena) | Practice repository repairs in Python and TypeScript | Full for attempts. [Grading and AI chat](backend/ARENA.md) require separate setup. |
| [Flashcards](http://localhost:5173/srs) and [Analytics](http://localhost:5173/analytics) | Review cards and track learning progress | Browser storage. AI generation needs a provider. |

The full stack runs FastAPI, Neo4j, Redis, PostgreSQL and Chroma alongside the web UI. Local uploads use the API's background processing. Java and C++ run in a dedicated Linux compiler container with OpenJDK 21, GCC C++20 and debuggers. Python tracing uses Linux and libseccomp in the API. The compiler shares a Unix socket with the API and has no network interface for external traffic.

**Local search.** The one-time installer downloads [EmbeddingGemma](https://ollama.com/library/embeddinggemma) to a persistent volume. If the Ollama registry fails, it checks the SHA-256 digest of a pinned [Docker Hub model](https://hub.docker.com/r/ai/embeddinggemma) before import. Review the [Gemma terms](https://ai.google.dev/gemma/terms). No GPU or API key is needed for local search. Imports, dependency maps and keyword search work while the model downloads.

**Privacy and storage.** Use trusted programs on a personal machine. Keep the stack on loopback. It runs submitted code and lacks public deployment authentication. Docker volumes hold local infrastructure data. Architect progress, drafts and other browser data are tied to the browser profile and origin. Changing from `localhost` to `127.0.0.1` or switching ports gives you a different browser storage area.

## Development

For ordinary UI changes, use `start.bat dev`. The following alternative runs the API and frontend directly on the host with the separate backend infrastructure. It requires Python 3.11, Node.js 22 and Docker. Stop the root stack first.

```powershell
# Terminal 1, from the repository root
cd backend
docker compose up -d
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn src.main:app --host 127.0.0.1 --port 8002 --reload
```

```powershell
# Terminal 2, for Celery-based uploads
cd backend
.\.venv\Scripts\python.exe -m celery -A src.celery_app worker --loglevel=info --pool=solo
```

```powershell
# Terminal 3
cd frontend
npm ci
npm run dev
```

For host development, see `backend/.env.example` and `frontend/.env.example`. Leave `VITE_API_BASE_URL` unset for Vite's same-origin proxy to port 8002. Set `GRAPH_API_TARGET` in the terminal before starting Vite to change its proxy destination. Never put private keys in `VITE_*` variables. They are visible in the browser. The Docker builds exclude frontend environment files, including in dev mode. If you previously used browser chat or card generation from a local Vite setup, those provider settings will not carry over automatically. Keep sensitive provider credentials behind a server-side proxy.

Native Windows Python cannot provide Linux tracing or access the compiler socket. Use the full Docker stack on Windows. For Linux host development see [compiler setup](frontend/src/features/visualizer/README.md#java-and-c-execution).

## Troubleshooting

- **Port 5173 busy** — Set `$env:SOCRATIC_PORT = '5180'` in PowerShell and run `.\start.bat` again. Use the URLs printed by the launcher. A root `.env` file can also set `SOCRATIC_PORT=5180`.
- **Startup failed** — Run `.\start.bat status` and `.\start.bat logs`. Check Docker Desktop's Linux engine, disk space and memory. Rerun startup after addressing the reported error. Avoid deleting volumes.
- **API or playback unavailable** — In full mode check [API health](http://localhost:5173/api/health) and `docker compose logs --tail 60 api compiler`. A healthy API alone does not prove a program compiles. Run the Frequency map example in the Visualizer to test Java or C++.
- **Model setup** — `model-init` exiting with code 0 is expected. For a failure, check `docker compose logs model-init ollama` and retry with `docker compose up -d model-init`.
- **Private certificate authority** — Set `$env:SOCRATIC_CA_BUNDLE` to the absolute path of a trusted public PEM certificate bundle before running the launcher. It uses [compose.ca.yaml](compose.ca.yaml). Never supply a private key.
- **Cloud vs local** — These launchers control local Docker only. They never create or stop an Oracle VM, trigger GitHub Actions or change a Vercel deployment.

## Testing

Run from the repository root with frontend dependencies and the backend test environment installed. Use Node 24 for the TypeScript model tests. Browser tests use Python Playwright and Chromium. Run those with the app already listening on port 5173.

```sh
node --experimental-strip-types --test --test-isolation=none frontend/e2e/architect.test.mjs
node --test --test-isolation=none deploy/oci-watch/*.test.mjs deploy/oci-timer/*.test.mjs
npm --prefix frontend run build
python frontend/e2e/architect.py
python frontend/e2e/dojo.py
```

For the launcher checks run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File deploy/test-local.ps1`. These tests simulate Docker operations and leave your services alone. See [Visualizer verification](frontend/src/features/visualizer/README.md#verification) for language-specific tests. For backend tests run `python -m pytest` inside `backend` with its virtual environment active.

## Build & Deployment

The frontend build produces `frontend/dist`. Static hosting can serve browser features. Server features need the API, plus the compiler service for Java and C++. Configure a same-origin `/api/` proxy and route direct page visits to `index.html`. Protect execution endpoints before exposing them to other users.

- [Frontend container](frontend/Dockerfile) and [Nginx routing](frontend/nginx.conf)
- [Backend deployment](backend/DEPLOYMENT.md) and [AWS guide](aws_deployment_guide.md)
- [Optional Oracle capacity alerts](deploy/oci-watch/README.md), [one-time VM provisioning](deploy/oci-watch/BOOTSTRAP.md) and [backup timer](deploy/oci-timer/README.md). These are separate from app deployment.

## Tech Stack
### Frontend
- React `^18.3.1` (lockfile resolved `18.3.1`)
- Vite `^5.1.0` (lockfile resolved `5.4.21`)
- TypeScript `^5.3.3`
- Tailwind CSS `^3.4.1` (lockfile resolved `3.4.19`)
- Framer Motion `^12.29.0`
- GSAP `^3.14.2` + `@gsap/react`
- Zustand `^4.5.0` (lockfile resolved `4.5.7`)
- Monaco Editor, React Flow, DnD Kit
- Axios for API transport
- Gemini or AWS Bedrock for optional browser chat and flashcard generation

### Backend
- FastAPI `0.104.1`
- Uvicorn `0.24.0`
- Pydantic `2.5.0`, pydantic-settings `2.1.0`
- Neo4j `5.14.1`
- ChromaDB `0.4.15`
- Redis `5.0.1`
- Celery `5.3.4` + RabbitMQ (broker)
- Tree-sitter parsers (Python/JS/TS/Java)
- Ollama EmbeddingGemma with 768-dimensional vectors and SQLite FTS5

### Infrastructure
- Local [Compose stack](compose.yaml) with [Vite override](compose.dev.yaml)
- Other Docker configurations (`backend/docker-compose.yml`, `backend/docker-compose.prod.yml`)
- Vercel config (`frontend/vercel.json`)
- Netlify config (`frontend/netlify.toml`)

## Architecture

### 1) Layered System Architecture
```mermaid
flowchart TB
    subgraph FE[Frontend Layer]
      UI[React UI Pages/Features]
      STORE[Zustand Store]
      LAB[Architect and Dojo]
      UI --> LAB
      CHAT[Browser AI client]
      API_CLIENT[Axios GraphRAG API Client]
    end

    subgraph API[API Layer]
      FASTAPI[FastAPI App src.main]
      ROUTERS[Upload/Query/Projects/Visualization Routers]
      MIDDLEWARE[CORS + Request ID + Error Handlers]
    end

    subgraph BL[Business Logic Layer]
      UPLOAD[UploadService + upload_tasks]
      PARSER[CodeParserService]
      QUERY[QueryService + CodeIndex]
      VIS[VisualizerAIService deterministic]
      GRAPH[GraphService]
      VECTOR[CodeIndex + Ollama]
      ANALYTICS[Client-side Analytics/SRS/Gamification]
    end

    subgraph DATA[Data Layer]
      NEO4J[(Neo4j)]
      SEARCH[(SQLite FTS5 + vectors)]
      REDIS[(Redis Cache)]
      RABBIT[(RabbitMQ)]
      SESSION[(./upload_sessions JSON)]
      LOCAL[(localStorage)]
    end

    UI --> STORE
    UI --> API_CLIENT
    UI --> CHAT
    API_CLIENT --> FASTAPI
    FASTAPI --> ROUTERS
    ROUTERS --> UPLOAD
    ROUTERS --> QUERY
    ROUTERS --> VIS
    VIS --> COMPILER[Java and C++ compiler service]
    UPLOAD --> PARSER
    UPLOAD --> GRAPH
    UPLOAD --> VECTOR
    UPLOAD -. Optional Celery .-> RABBIT
    QUERY --> GRAPH
    QUERY --> VECTOR
    QUERY --> REDIS
    GRAPH --> NEO4J
    VECTOR --> SEARCH
    UPLOAD --> SESSION
    ANALYTICS --> LOCAL
    LAB --> LOCAL
```
This architecture reflects the shipped split between browser-driven experience and FastAPI-backed project intelligence. Upload and parsing are asynchronous-capable through Celery, while queries and Python, Java and C++ traces use the API. Visualizer graphs and JavaScript and TypeScript traces run in browser workers. LocalStorage is used for user-side analytics, SRS, and personalization state, while project graph/vector state lives in Neo4j/SQLite.

Caption: Layered architecture from UI to storage with queue/cache boundaries.
Alt text: Multi-layer system diagram showing React frontend, FastAPI backend, services, and databases with data flow arrows.

### 2) Privacy & Trust Layer (detailed)
```mermaid
flowchart LR
    U[User Input: Chat/Code/Uploads] --> V1[Client validation + size limits]
    V1 --> API[FastAPI validation + Pydantic models]
    API --> V2[Request ID + structured errors]
    V2 --> P1[Project processing]
    P1 --> D1[(Neo4j/SQLite/Redis)]
    P1 --> S1[(upload_sessions JSON)]
    API --> E1[Execution policy gate]
    E1 -->|allowed| EXE[Deterministic subprocess trace]
    E1 -->|blocked| ERR[403 sandbox_blocked]
    D1 --> Q[Query/Graph/Context responses]
    Q --> A1[Frontend render]
    A1 --> A2[Local-only analytics aggregates]
    A2 --> ADM[Admin-like trend view in app]
```
The API validates requests, assigns request IDs and checks execution settings. Keep untrusted clients away from the local stack.

Caption: Privacy/trust checkpoints from request validation to policy-gated execution and local analytics.
Alt text: Pipeline showing validation, policy gating, data persistence, and response rendering with trust checkpoints.
### 3) Application Role Flows
```mermaid
flowchart LR
    LAND[Landing] --> HUB[Learning Hub]
    LAND --> APP["/app"]
    LAND --> BUILD["/build"]
    LAND --> DOJO["/dojo"]
    LAND --> VIS["/visualizer"]

    subgraph Learner["Role: Learner User"]
      HUB --> DOJO
      DOJO --> SRS["/srs"]
      SRS --> ANALYTICS["/analytics"]
      ANALYTICS --> ACH["/achievements"]
    end

    subgraph Builder["Role: Builder IDE User"]
      APP --> BUILD
      BUILD --> CHAT[Chat + CodeEditor]
      CHAT --> GRAPH[Graph Panel]
      CHAT --> VIS
    end

    subgraph Maintainer["Role: Project Maintainer Admin-like"]
      UPLOAD[ProjectUpload] --> STATUS[Upload Status Polling]
      STATUS --> PROJECTS["/api/projects"]
      PROJECTS --> DELETE[Delete/Update project data]
    end

    ACH --> EXIT[Exit/Return routes]
    VIS --> EXIT
```
The app exposes role-like journeys via route surfaces rather than backend RBAC roles. Learner flow emphasizes Dojo->SRS->Analytics->Achievements loop. Builder flow emphasizes editor/chat/graph/visualizer iteration. Maintainer-like actions are project upload and lifecycle endpoints, currently without enforced auth middleware on route handlers.

Caption: User journeys across learner, builder, and maintainer-style flows.
Alt text: Role flow map connecting landing entry points to core route experiences and action endpoints.

### 4) Data Flow Diagram
```mermaid
flowchart TB
    FE[Frontend: Upload/Chat/Dojo/Visualizer/Architect] --> API[FastAPI /api routes]
    API --> VAL[Pydantic validation + limits]
    VAL --> UQ{Request Type}
    UQ -->|Upload| TASK[Celery task or local fallback thread]
    UQ -->|Query| QRY[QueryService + CodeIndex]
    UQ -->|Visualization Graph| GV[QueryService graph mode]
    UQ -->|Visualization Execution| XV[Visualizer deterministic subprocess]

    TASK --> PARSE[Tree-sitter parser]
    PARSE --> GRAPH[(Neo4j)]
    PARSE --> EMBED[Local EmbeddingGemma]
    EMBED --> VDB[(SQLite FTS5 + vectors)]
    QRY --> GRAPH
    QRY --> VDB
    QRY --> CACHE[(Redis)]
    GV --> GRAPH
    XV --> TRACE[Execution trace payload]

    GRAPH --> RESP[JSON responses]
    VDB --> RESP
    TRACE --> RESP
    RESP --> FE
    FE --> LOCAL[(localStorage analytics/SRS/gamification)]
```
Uploads are transformed through parsing/entity extraction then stored in graph/vector stores. Query APIs coordinate structural and semantic lookups with optional Redis caching. Visualizer graph mode queries persisted graph state, while execution mode runs code in a deterministic isolated subprocess path. Frontend-only analytics/SRS data is persisted separately in localStorage and does not currently sync to backend.

Caption: End-to-end flow from frontend requests through backend processing, storage, and client-side analytics.
Alt text: Data flow chart showing upload/query/visualizer branches, databases, and return to frontend.

### 5) AI / ML Pipeline Diagram
```mermaid
flowchart LR
    subgraph OfflineOrBatch[Offline / Batch-like]
      SRC[Uploaded code files] --> PARSE[AST + entity extraction]
      PARSE --> FEAT[Feature text chunks]
      FEAT --> EMB[Local EmbeddingGemma]
      EMB --> CH[(SQLite FTS5 + vectors)]
      PARSE --> G[(Neo4j code graph)]
    end

    subgraph Realtime[Realtime]
      PROMPT[User query/chat prompt] --> CTX[Context retrieval]
      CTX --> MERGE[Graph + vector merge]
      MERGE --> OUT[Context answer payload]
      CODE[Visualizer code input] --> DET[Deterministic analyzer]
      DET --> CG[Call graph]
      DET --> XT[Execution trace]
    end

    CH --> CTX
    G --> CTX
```
Code search uses local embeddings. The Visualizer builds graphs in the browser and runs code in a browser worker, Python subprocess or compiler service depending on language.

Caption: Practical AI/ML pipeline split between embedding/indexing and realtime retrieval/visualization.
Alt text: Diagram separating offline embedding/index build and realtime retrieval plus deterministic visualizer outputs.

### 6) Why-this-stack Diagram
```mermaid
flowchart LR
    T1[React + Vite] --> C1[Fast interactive SPA + rapid iteration] --> O1[Responsive learning UX]
    T2[Zustand persist] --> C2[Simple global state + local persistence] --> O2[Cross-page continuity]
    T3[FastAPI + Pydantic] --> C3[Typed contracts + auto docs] --> O3[Faster API iteration]
    T4[Neo4j] --> C4[Graph traversals for code relationships] --> O4[Dependency and impact views]
    T5[FTS5 + local embeddings] --> C5[Semantic code retrieval] --> O5[Context-aware assistance]
    T6[Celery + RabbitMQ] --> C6[Async upload processing] --> O6[Non-blocking ingestion]
    T7[Tree-sitter] --> C7[Deterministic multi-language parsing] --> O7[Reliable entity extraction]
    T8[Deterministic visualizer engine] --> C8[Traceable call/execution analysis] --> O8[Trustworthy step-by-step behavior]
```
This stack prioritizes understandable behavior over opaque automation: graph/vector retrieval is explicit, and visualizer analysis is deterministic. Frontend keeps learning UX fluid while backend handles heavy parsing and persistence. Async tasking prevents upload bottlenecks in normal operation. The result is a prototype-friendly architecture that can evolve toward hardened production controls.

Caption: Technology-to-capability-to-outcome mapping for core product decisions.
Alt text: Mapping graph linking each major technology choice to capability and user-facing outcome.

Mermaid export (local one-liner):
```bash
npx @mermaid-js/mermaid-cli -i diagram.mmd -o diagram.svg
```

## Directory Structure
```text
socraticDev/
|-- backend/
|   |-- src/
|   |   |-- api/            # FastAPI routers
|   |   |-- config/         # Settings/env model
|   |   |-- models/         # Domain + API models
|   |   |-- services/       # Core business services (graph/vector/parser/upload/visualizer)
|   |   |-- tasks/          # Celery async ingestion task
|   |   `-- utils/          # Logging/errors
|   |-- tests/
|   |   |-- unit/
|   |   `-- integration/
|   |-- docker-compose.yml
|   |-- docker-compose.prod.yml
|   `-- requirements.txt
|-- frontend/
|   |-- src/
|   |   |-- components/     # Landing sections + shared visual components
|   |   |-- pages/          # Route pages
|   |   |-- features/       # Domain feature modules (chat, dojo, visualizer, srs, analytics, etc.)
|   |   |-- store/          # Zustand app state
|   |   |-- services/       # API + AI provider clients
|   |   |-- hooks/          # Reusable custom hooks
|   |   |-- ui/             # Primitive UI components
|   |   |-- utils/          # Utilities
|   |   `-- styles/         # Global tokens/CSS
|   |-- package.json
|   `-- vite.config.ts
|-- compose.yaml
|-- compose.dev.yaml
|-- deploy/                # Launchers, compiler, model setup and OCI workflows
|-- start.bat
|-- stop.bat
|-- guide.md
`-- requirements.md
```
See [Component Index](#component-index) for per-module details and exports.

## Component Index
- [System design simulator](frontend/src/features/architect/model.ts) and [course](frontend/src/features/architect/course.ts)
- [Dojo games](frontend/src/features/dojo/arcade.ts) and [Interview Arena](backend/ARENA.md)
- [Visualizer](frontend/src/features/visualizer/README.md) and [compiler](deploy/visualizer)
- [Codebase Explorer](backend/EXPLORER.md)

### Index Method (how to read this)
Each module is indexed with:
- Relative path
- Purpose
- Inputs/props or API shape
- Internal state/lifecycle note
- Key exports/methods
- External dependencies
- Example usage pointer
- Test pointer
- Complexity note

Where exact internals cannot be fully inferred without runtime interaction, entries are marked `manual-review`.

### Pattern-based detail map (selected modules)
| Pattern | Purpose | Inputs / Props | State / Lifecycle | Tests | Complexity |
|---|---|---|---|---|---|
| `frontend/src/pages/*` | Route-level composition | Router params + feature props | React hooks lifecycle | No dedicated frontend tests found | Render-bound |
| `frontend/src/features/*/*.tsx` | Feature UI logic | Component props/interfaces in file | React state/effects | No dedicated frontend tests found | UI logic, usually O(n) over list size |
| `frontend/src/features/*/*.ts` | Feature service/types/evaluators | Function args + typed interfaces | Stateless unless hook file | No dedicated frontend tests found | Function-specific |
| `frontend/src/components/*` | Landing/shared presentation blocks | Props in component | Motion + view hooks | No dedicated frontend tests found | Animation/render-bound |
| `backend/src/api/*` | FastAPI routes | Pydantic request models/form-data/path params | Per-request | Covered partially by `backend/tests/unit/test_api.py` | Endpoint orchestration |
| `backend/src/services/*` | Core backend business logic | Service method signatures | Singleton managers/cached clients | Unit/integration tests exist for selected services | From O(1) cache to O(V+E) graph traversals |
| `backend/src/models/*` | Domain and API contracts | Pydantic/dataclass fields | N/A | `test_models.py` | N/A |
| `backend/src/tasks/*` | Async pipeline tasks | Celery task args | Worker process lifecycle | `test_upload_tasks.py` | Batch O(files + entities + relationships) |
| `backend/src/utils/*` | Logging/errors/utilities | Function args/exceptions | N/A | `test_errors.py` | N/A |
### Detailed critical modules
| Path | Purpose | Inputs/Props | Internal state/lifecycle | Key methods/exports | External dependencies | Example usage | Tests | Complexity |
|---|---|---|---|---|---|---|---|---|
| `frontend/src/store/useStore.ts` | Global app state + persisted editor/chat/project context | Zustand actions + typed entities | Persist middleware and in-memory updates | `useStore`, document/chat snippet actions | Zustand, browser storage | Imported by most pages/features | indirect only | Action-dependent; list/tree ops mostly O(n) |
| `frontend/src/services/graphrag-api.ts` | Frontend API client | Typed request interfaces | Axios interceptors + fallback analyzer endpoint probing | `graphragAPI` singleton | Axios | `graphragAPI.getGraphVisualization(...)` | manual-review | Request-bound |
| `frontend/src/services/gemini.ts` | Browser-side generative chat + flashcard generation via Gemini or Bedrock | `sendMessageToGemini`, `generateFlashcardsWithGemini` | lazy client initialization | provider service exports | Google and AWS SDKs | Used by `useChat` and SRS flow | manual-review | Prompt/token-bound |
| `frontend/src/features/chat/useChat.ts` | Chat orchestration and context enrichment | `sendMessage(content, opts)` | `isLoading`/`error` hook state | `useChat` | Store + AI provider client | Used by `ChatPanel`, `BuildModePage` | manual-review | O(message_history) |
| `frontend/src/features/editor/CodeEditor.tsx` | Monaco editor wrapper + selection/context actions | `CodeEditorProps` | React + Monaco lifecycle | default component | `@monaco-editor/react` | In `/app` and `/build` | manual-review | Render/cursor operations |
| `frontend/src/features/visualizer/useCodeAnalysis.ts` | Visualizer worker and API orchestration | code, language, mode | abort signal and worker disposal | `useCodeAnalysis` | `graphragAPI` | Used by `CodeVisualizer` | manual-review | O(nodes+edges) sanitization |
| `frontend/src/features/dojo/DojoPage.tsx` | Dojo challenge container and routing | challenge source/language/mode controls | multiple mode state transitions | default component | dojo mode components + analytics | route `/dojo` | manual-review | mode dependent |
| `frontend/src/features/srs/useSRS.ts` | SRS engine + persistence/import/export | card/review operations | localStorage-backed hook state | `useSRS`, `createCard`, `createCodeCard` | localStorage only | SRS dashboard/session | manual-review | review operations O(n cards/log) |
| `frontend/src/features/analytics/useAnalytics.ts` | Event-backed metrics derivation | record event/challenge/review | local event log + memoized metrics | `useAnalytics` | localStorage | analytics dashboard + gamification bridge | manual-review | O(events) derivation |
| `frontend/src/features/gamification/useGamification.ts` | XP/league/quests integration | derived from analytics events | local persistence + sync effect | `useGamification` | localStorage + analytics hook | achievements page | manual-review | O(events + achievements) |
| `backend/src/main.py` | FastAPI app entry, middleware, router mounting | settings/env | app lifespan + middleware chain | `app`, handlers | FastAPI | `uvicorn src.main:app` | `test_api.py` | Request-bound |
| `backend/src/api/upload.py` | Upload endpoints (file/GitHub/status) | multipart form + path params | per-request stateless | `upload_project`, `upload_from_github`, `get_upload_status` | UploadService | `/api/upload/*` | `test_api.py`, task tests | Upload-size/data-bound |
| `backend/src/services/upload_service.py` | Session management + celery/local fallback + Git clone flow | file tuples/repo URL/user id | file-backed sessions + background thread | `UploadService`, `get_upload_service` | filesystem, git, threading | called by upload API | `test_upload_tasks.py` | O(files) collection and dispatch |
| `backend/src/tasks/upload_tasks.py` | Parse source, persist graph and queue local indexing | celery task args | worker lifecycle | `process_project_upload` + async impl | Celery, parser, graph/vector services | queued from upload service | `test_upload_tasks.py` | O(files + entities + embeddings) |
| `backend/src/services/query_service.py` | Cross-store query orchestration + graph visualization shaping | function/query/project filters | optional cache branch | `QueryService`, `GraphFilters` | GraphService, VectorService, Redis | query/visualization routes | `test_query_service.py` | Graph traversal + vector search |
| `backend/src/services/graph_service.py` | Neo4j persistence and graph traversals | entities/relationships/project IDs | manager-backed async sessions | `GraphService` | Neo4j driver | upload/query/project workflows | `test_graph_service.py` | Traversal O(V+E) typical |
| `backend/src/services/code_index.py` | Local hybrid retrieval | Source files and symbol locations | API worker | `CodeIndex` | SQLite and Ollama | Explorer and Arena | `test_code_index.py` | CPU and storage limits |
| `backend/src/services/vector_service.py` | Chroma persistence and semantic retrieval | embeddings + metadata | singleton manager access | `VectorService` | Chroma | legacy collections | `test_vector_service.py` + integration | search vendor-dependent |
| `backend/src/services/visualizer_ai_service.py` | Deterministic Python call graph/execution trace engine | mode/code/lang/limits | subprocess trace runner | `VisualizerAIService` | `ast`, subprocess | `/api/visualization/analyze` | manual-review | O(AST) for graph; O(steps) for trace |

## API Contracts

Examples below use the host development API at port 8002. For the local Compose stack, use the published web port (default 5173) for `/api/*` routes, including `GET /api/health`. The unprefixed service endpoints are internal to Docker. See [Arena routes](backend/src/arena/api.py) for device-owned attempts.

Auth requirements:
- No enforced bearer auth on mounted endpoints by default.
- `backend/src/api/auth.py` contains JWT helpers but router is not mounted in `src/main.py`.

### Route summary

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/` | Root metadata | none |
| GET | `/api/health` | Same-origin launcher readiness | none |
| GET | `/health` | Basic app health | none |
| GET | `/health/` | Extended health router basic | none |
| GET | `/health/detailed` | Service status details | none |
| GET | `/health/metrics` | Cache/metrics snapshot | none |
| POST | `/api/upload/project` | Upload project files (multipart) | none |
| POST | `/api/upload/github` | Upload GitHub repo for processing | none |
| GET | `/api/upload/status/{session_id}` | Poll upload status | none |
| POST | `/api/query/callers` | Find callers | none |
| POST | `/api/query/dependencies` | Find dependencies | none |
| POST | `/api/query/impact` | Impact analysis | none |
| GET | `/api/query/index/{project}` | Index progress | X-Preview-Token |
| POST | `/api/query/index/{project}/retry` | Refresh index | X-Preview-Token |
| POST | `/api/query/discover/{project}` | Ranked file spans | X-Preview-Token |
| POST | `/api/query/search` | Semantic search | none |
| POST | `/api/query/context` | Retrieve LLM context | none |
| GET | `/api/projects/` | List projects | none |
| GET | `/api/projects/{project_id}` | Project stats | none |
| PUT | `/api/projects/{project_id}` | Incremental update scaffold | none |
| DELETE | `/api/projects/{project_id}` | Delete project | none |
| POST | `/api/visualization/graph` | Graph view data | none |
| POST | `/api/visualization/analyze` | Deterministic call/execution analysis | none (policy-gated execution) |

### Contracts and examples
#### POST `/api/upload/project`
Request: multipart form-data
- `project_name` (string)
- `user_id` (optional string, default `default_user`)
- `files` (one or many file parts)

Response example:
```json
{
  "session_id": "session_ab12cd34ef56",
  "project_id": "proj_ab12cd34ef56",
  "status": "pending",
  "message": "Upload initiated for project: my-project"
}
```

curl:
```bash
curl -X POST http://localhost:8002/api/upload/project \
  -F "project_name=my-project" \
  -F "files=@src/main.py"
```

#### POST `/api/upload/github`
Request: multipart form-data with `project_name`, `github_url`, optional `user_id`, optional `branch`.

curl:
```bash
curl -X POST http://localhost:8002/api/upload/github \
  -F "project_name=my-project" \
  -F "github_url=https://github.com/org/repo"
```

#### GET `/api/upload/status/{session_id}`
```bash
curl http://localhost:8002/api/upload/status/session_ab12cd34ef56
```

#### Query endpoints
`/api/query/callers`, `/api/query/dependencies`, `/api/query/impact`, `/api/query/search`, `/api/query/context`

Canonical request examples:
```json
{
  "function_id": "func:main.calculate",
  "project_id": "proj_ab12cd34ef56",
  "max_depth": 5
}
```

```json
{
  "query": "binary search edge cases",
  "project_ids": ["proj_ab12cd34ef56"],
  "top_k": 20
}
```

```bash
curl -X POST http://localhost:8002/api/query/search \
  -H "Content-Type: application/json" \
  -d "{\"query\":\"binary search\",\"project_ids\":[\"proj_ab12cd34ef56\"],\"top_k\":20}"
```

#### Project endpoints
```bash
curl http://localhost:8002/api/projects/
curl http://localhost:8002/api/projects/proj_ab12cd34ef56
curl -X PUT http://localhost:8002/api/projects/proj_ab12cd34ef56 -H "Content-Type: application/json" -d "{\"changed_files\":[],\"deleted_files\":[\"src/old_file.py\"]}"
curl -X DELETE http://localhost:8002/api/projects/proj_ab12cd34ef56
```

#### Visualization endpoints
Graph request example:
```json
{
  "project_id": "proj_ab12cd34ef56",
  "view_mode": "file",
  "include_external": true,
  "include_isolated": true,
  "max_nodes": 500,
  "max_edges": 2000
}
```

Analyze request example:
```json
{
  "mode": "execution",
  "code": "def add(a,b):\n  return a+b\nprint(add(1,2))",
  "language": "python",
  "max_steps": 1000,
  "timeout_ms": 3000,
  "allow_execution": true
}
```

```bash
curl -X POST http://localhost:8002/api/visualization/analyze \
  -H "Content-Type: application/json" \
  -d "{\"mode\":\"graph\",\"language\":\"python\",\"code\":\"def f():\\n  pass\"}"
```

## Data Flow & State Management
```mermaid
flowchart LR
    UI[React Routes] --> STORE[Zustand useStore]
    UI --> ARCH[Architect drafts and results] --> LS
    STORE --> CHAT[Chat features]
    STORE --> EDITOR[Editor docs/tabs]
    STORE --> PROJECT[Uploaded project context]
    CHAT --> PROVIDER[Gemini or Bedrock]
    PROJECT --> API[graphrag-api client]
    API --> BACKEND[FastAPI]
    BACKEND --> DB[(Neo4j/SQLite/Redis)]
    SRS[SRS hook] --> LS[(localStorage)]
    ANALYTICS[Analytics hook] --> LS
    GAMI[Gamification hook] --> ANALYTICS
```
Frontend keeps most UX state in Zustand + feature hooks. Project graph/context comes from backend APIs, while flashcards/analytics/gamification are local-first in browser storage. Chat model usage label in product UI is documented as **amazon-nova-lite**. Legacy provider wiring still exists in code and is tracked in validation flags.

## AI/ML Section
### What is implemented
- Embeddings pipeline:
  - Ollama encodes source passages and search queries with EmbeddingGemma.
  - `code_index.py` stores normalized vectors and keyword chunks in SQLite. Chroma is a legacy service.
- Semantic retrieval:
  - QueryService merges vector similarity + graph lookups.
- Generative chat/cards:
  - The browser client defaults to Gemini and also supports Bedrock. Arena uses its own server-side Gemini configuration.
- Deterministic code analysis:
  - `backend/src/services/visualizer_ai_service.py` (AST + subprocess trace; no LLM needed for visualizer).

### Inference modes
- Offline/batch-ish: upload task parsing + embedding generation.
- Realtime: chat prompt completion, context retrieval, visualizer analysis API calls.

### Explainability / observability
- Visualizer returns explicit `steps`, `meta`, and policy state.
- Query/impact flows are graph-traversal based (transparent structure).
- No dedicated model drift monitoring pipeline present.

## Styling & Theming
- Tailwind CSS + global CSS tokens in `frontend/src/styles/globals.css`.
- Theme state in store (`light`/`dark`), toggled via `ThemeToggle`.
- Custom cursor with desktop/reduced-motion/pointer gating.
- Motion stack: Framer Motion, GSAP, Lenis.
