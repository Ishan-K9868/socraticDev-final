# Codebase Explorer

Open **Project** in `/app` and choose a folder, a ZIP or a GitHub URL. After indexing, use **Explore dependencies** or the Graph tab. Re-import projects created before this upgrade. Older indexes have file-level caller attribution and their temporary GitHub clones were discarded.

## Reading the map

- Folders groups by directory. Choose a depth or select a folder to open its members. Clusters uses Louvain on an undirected projection of import links. Groups are inferred, and links between groups retain direction.
- Files shows imports. Symbols includes definitions, imports, uses, calls and inheritance. Calls shows statically resolved invocations. Passing a function to `map` counts as a use. Cycles shows strongly connected groups of files with internal edges.
- Select a node to inspect incoming and outgoing links. Line numbers on links refer to the importing or calling file. Use **Focus here** to see a local neighborhood. Potential impact follows incoming relationships, excluding ownership and the origin. **Trace path** finds a shortest directed path to a destination within the current view.
- **Open file** jumps to a declaration when its location is available. **Attach to chat** adds up to 60 lines and 6,000 characters. It doesn't submit a message.
- Arena serves only saved candidate source through the existing attempt ownership check. Opening Graph flushes editable changes. The next open recomputes links with cached per-file syntax. Timers continue while exploring.

## Runtime and limits

Use the normal API and Neo4j configuration. The Vite dev and preview servers proxy `/api` to `http://127.0.0.1:8002` by default. Set `GRAPH_API_TARGET` to change the proxy or `VITE_API_BASE_URL` to configure a separate API origin. A separate static hosting service needs a corresponding API route. Graph-only uploads work without Gemini. The root Compose stack configures local search automatically.

GitHub and ZIP previews use a compressed snapshot of supported UTF-8 source files in the API upload session directory. The random token returned at upload is stored in the browser tab's session storage. A preview requires both the project ID and token. Each preview is capped at 512 KiB. Access expires after 24 hours. Older archive files are removed on later snapshot writes. Schedule periodic cleanup for strict retention. Share the directory between API replicas. Protect it as private source. Opened documents can persist locally with the app's editor state. Resetting the project detaches those documents and removes the session token. Folder previews use browser-local files.

The upload graph is a snapshot. Re-import to index later repository changes. The same applies to archived projects with old parser results. Static inference is conservative for dynamic calls, overloaded methods, custom module loaders, type-only exports, paths outside supported source types and nonstandard package roots. Check file diagnostics and the underlying code before acting on impact results.

The API bounds map responses at 20,000 nodes and 60,000 relationships. A partial response is labeled. Layout and traversals operate in a Web Worker. Filtered views and pages affect the map, while neighborhood traversal uses all loaded links in the selected mode. A page shows up to 48 cards plus a pinned focus and up to 150 connections. Search and the inspector can reach other pages. The independent function impact API traverses incoming calls up to 10 hops and 10,000 examined relationships.

## Verification

From `backend` with a disposable Postgres database and isolated Docker runner available, run `ARENA_RUNNER=docker ARENA_INTEGRATION=1 .venv/bin/python -m pytest tests/unit`. From the project root with Chromium and Python Playwright installed and the services running, run `python frontend/e2e/explorer.py`. The browser test creates a small project and an Arena attempt. Set `EXPLORER_URL` to target another local origin.

## Local code search

With Docker Compose v2, run `docker compose up -d --build` at the **repository root**. Use [the app](http://localhost:5173/app). Keep the stack local and protect the volumes as source code. The older file under `backend/` is for developers running the app separately.

1. Import a project. The graph is built from parsed syntax. The model downloads once through Ollama and the background worker indexes source independently of graph navigation.
2. Use **Search code** for behavior descriptions and identifiers. **Keyword only** bypasses model inference. The ordinary graph search still filters names in the current view. The search drawer shows progress, partial results and retry options. Select a match to see the file in the map, open its source range or attach an excerpt to chat. A manual chat submission may use a separate provider.
3. In **Files**, select a file and choose **Find similar files** once indexing is complete. Up to five related files appear in the inspector. Existing imports retain their direction. Other suggestions have purple dotted links without arrowheads. The similarity calculation never changes cycles, impact, paths, communities or incoming/outgoing counts.
4. In Arena, open **Graph** after saving edits. Search is scoped to the saved candidate files. Each changed draft gets a separate snapshot. Reference solutions, grading logic and hidden tests are excluded. The interview clock keeps running.

### What the index contains

- The API stores a 24-hour SQLite index in `upload_sessions`. Use one local filesystem for the API and upload worker. The default root stack runs uploads in-process. SQLite WAL is intended for a single host. Use an external job queue and storage design before scaling across machines.
- FTS5 indexes supported source in blocks up to 60 lines and 1,600 characters, preferring parser boundaries. It splits camel case and snake case, stems words, and uses BM25. Files over 512 KiB and binary files are skipped. Each snapshot has a 16,000-block cap. The UI reports omissions.
- Adjacent blocks share a semantic passage up to 240 lines or 12,000 characters. Small passages use source directly. Longer ones use compact extracts of declaration names and frequent terms to bound CPU time. This trades some fine-grained meaning for faster indexing. The progress counter tracks covered blocks. It does not count model calls.
- Ollama handles batches of two passages, with two inference threads. Normalized 768-dimensional vectors are reused by SHA-256 of the model input and installed model digest. A versioned database separates incompatible preprocessing. Pending text is cleared on completion. Queries combine cosine and keyword rankings, prioritizing exact class and function declarations ahead of imports and reducing common test and re-export distractions. Related files use the mean of a file's vectors against other passages with a 0.58 cosine floor. Similarity indicates a suggestion, never proof of shared behavior.
- Search needs the tab's upload capability, sent as `X-Preview-Token`. The API accepts `GET /api/query/index/{project}`, `POST /api/query/index/{project}/retry`, and `POST /api/query/discover/{project}` with either `{"query":"validate a payment","limit":8}` or `{"path":"src/billing.py","limit":5}`. Add `"keyword_only":true` for lexical queries. The discover response contains file paths, spans and scores. Source preview uses a separate endpoint. Multi-project `/api/query/search` accepts a `preview_tokens` map keyed by project ID.
- Expired search records are inaccessible and are swept at worker startup and every 15 minutes. This policy covers the current search index. Neo4j graph storage, browser editor state and uploaded source snapshots have their own lifetimes. Reimport legacy projects or expired snapshots to enable search.

### Troubleshooting and verification

- Run `docker compose ps -a` and `docker compose logs model-init ollama`. A successful one-shot initializer exits with code 0. Verify the model with `docker compose exec ollama ollama list`. If downloads are blocked, restore registry access and run `docker compose run --rm model-init`. Select **Retry** in the drawer. The worker also retries with bounded backoff. Existing model volumes survive `docker compose down`.
- Outside Docker, run `ollama pull embeddinggemma` with Ollama running on the API machine. `OLLAMA_URL` defaults to `http://127.0.0.1:11434`. Only configure a trusted local address. That endpoint receives model inputs. No Gemini key, hosted embedding provider, or daily API allowance is involved. CPU, disk, memory and model context limits still apply.
- For a live model check, install Python Playwright and Chromium, start Compose, then run `python frontend/e2e/local_search.py`. It creates a disposable project and an Arena attempt. Set `EXPLORER_URL` for a different local port. The deterministic backend tests in `tests/unit/test_code_index.py` also exercise outages, retry, expiration, access isolation, cache reuse and invalid model responses.

### Installation behind a proxy

The one-shot installer checks Ollama for an existing model before making any external request. On first use, it tries the Ollama registry twice. If that fails, it downloads the public EmbeddingGemma 300M Q8_0 layer from Docker Hub (`ai/embeddinggemma`, converted by Unsloth), checks its size and SHA-256, and imports it into the local Ollama volume. See [Gemma terms](https://ai.google.dev/gemma/terms). The installer receives no repository content. If both registries are blocked, the graph and keyword search remain available.

If your development network intercepts TLS, use your trusted PEM **CA bundle** including the necessary public and private CA certificates. Keep the bundle outside the project directory. Never supply a private key. This override makes the bundle available to the installers and Git without turning off verification.

```sh
export SOCRATIC_CA_BUNDLE=/absolute/path/to/ca-bundle.crt
docker compose -f compose.yaml -f compose.ca.yaml up -d --build
```

To exercise recovery end to end on a disposable local Compose stack, run the following from the repository root. This test temporarily stops the stack's Ollama service, imports a ZIP, checks file previews, graph edges and definition ranking, then restarts the model and checks hybrid search. Avoid running it against a shared instance.

```sh
cd backend
EXPLORER_OUTAGE_TEST=1 .venv/bin/python -m pytest tests/integration/test_local_search.py
```
