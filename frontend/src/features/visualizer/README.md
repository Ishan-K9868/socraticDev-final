# Code Visualizer

Open `/visualizer`. The checkout example starts with a local graph. Select a node to highlight its definition or follow a caller in the inspector. Choose **Execution trace** and **Run trace** to execute a snippet. Ctrl or Cmd + Enter runs the current mode in the editor.

| Languages | Call graph | Playback |
| --- | --- | --- |
| Python | Local Tree-sitter | CPython on the configured API |
| JavaScript and TypeScript | Local Tree-sitter | QuickJS in a disposable browser worker |
| Java | Local Tree-sitter | OpenJDK 21 and Java Debug Interface (JDI) |
| C++ | Local Tree-sitter | GCC C++20 and GDB |
| C, C#, Go, Rust and Ruby | Local Tree-sitter | Graph only |

The editor keeps one draft per language while the page stays mounted. No source code is saved to the learning event log. Switching languages never runs a program. Python, Java and C++ send source to the configured server on Run. The compiler also receives any standard input. Keep credentials out of snippets.

## Reading a trace

- Use the slider, arrows or first and last controls. Space toggles playback when focus is outside an input or button. Step over skips deeper frames. Step out moves up a frame.
- Click a line in the editor to jump to its next recorded visit, wrapping to the first. Select a variable name to inspect previous observations across frames. The history includes the frame name and jumps to earlier steps.
- **State** follows your code through each call. The active row shows the current invocation. Earlier rows show what is waiting. Select a waiting row to revisit that step. As a call finishes, its recorded return value moves into the caller’s calculation. Enable reduced motion in your system settings to skip playback animations.
- **Evaluate** means the expression is still pending. **Return** means the runtime reported a result. Simple expressions substitute available locals, array entries and unambiguous call results. Complex expressions, multiple statements on one line and missing debugger values can remain symbolic. These illustrations use snapshots and never execute your expression a second time.
- Python, Java and C++ line events generally precede the statement. Changes since the previous stop in the same call appear alongside the new line. JavaScript and TypeScript record assignments after updates and show the outcome of instrumented if conditions. Array cells highlight changes by index. Playback cannot undo side effects.
- The console accumulates recorded output. The final event includes any remaining text. A cap or runtime error may produce a partial trace.

## Investigating a program

**Memory** displays a snapshot of the current frame. Try Insertion sort, Linked list or Binary tree. Matching @ numbers identify the same object, including aliases and cycles. Use Prev and Next to skip frames without objects. Orange indicates a new or changed field relative to the preceding snapshot. An object leaving the frame can disappear from this view without being destroyed. Each snapshot displays at most 16 objects and 20 fields per object.

**Live graph** overlays recorded calls on the single-file graph. The count beside a function is the number of entries through the current step. A green link has been taken, and an animated edge follows the active stack. Selecting a function jumps to its next visit. Anonymous functions and ambiguous names may share a card.

**Predict** creates up to four numeric questions and an output question from the recording. An explanation follows each choice. Completed rounds record a score in local learning analytics. The Dojo hub links to `/visualizer?practice=predict` with JavaScript selected. Opening the link does not execute the draft. Quiz results are practice data and do not grant competitive XP.

## Boundaries and maintenance

`graph.worker.ts` loads one grammar and walks the syntax tree. It collects definitions before linking calls, resolves lexical names and shows unresolved targets as external. Recursion has a loop badge. Dashed edges indicate imports, membership or inheritance. This single-file approximation cannot infer runtime dispatch, callback targets, overloads or cross-file aliases reliably. Graphs stop at 120 nodes or 240 edges.

`trace.worker.ts` transforms synchronous JavaScript with Babel and runs it inside a QuickJS WebAssembly context. TypeScript types are erased without type checking. The guest has no browser or Node bindings. Use self-contained programs without imports, async functions or generators. Object displays are bounded previews. Instrumentation can affect unusual scope, proxy and reflection behavior. QuickJS limits include a 24 MiB heap, a 512 KiB stack and a three-second interrupt budget. A separate worker deadline covers loading and transformation. Large grammars and the JS tracer are fetched on demand.

Python traces require Linux, libseccomp.so.2 and kernel support for seccomp filters. `visualizer_runner.py` is executed in a fresh isolated CPython process with a clean environment and a narrow syscall allowlist. The runner drops root privileges, preloads allowed modules, constrains CPU time, address space, file size and descriptors, and blocks file opening, networking and process creation before compiling user code. Failure to apply the policy blocks execution. Use the Linux backend container on other operating systems. The server permits two concurrent traces per API worker and enforces an eight MiB snapshot budget. Cancelling discards the client result. The server may continue up to its execution limit.

The worker shares the host kernel. Require suitable authentication and external rate limits before internet exposure. Keep the existing API execution flags disabled in environments where the risk is unacceptable.

UI defaults are 50,000 source characters, 1,000 recorded steps, 32,768 output characters and a three-second execution budget. The server can impose tighter limits.

## Java and C++ execution

At the repository root, run `docker compose up -d --build`. The API connects to a dedicated compiler container over a shared Unix socket. There is no network listener to configure. Rebuild the compiler after changing `deploy/visualizer`. The UI displays setup guidance if the worker is unavailable.

For a Linux development API outside Compose, start the worker separately from the repository root. The directory should only be accessible to the development user and the container.

```sh
docker build -t socratic-compiler deploy/visualizer
mkdir -p "$HOME/.socratic-compiler"
chmod 700 "$HOME/.socratic-compiler"
docker run -d --rm --name socratic-compiler --init --network none --read-only \
  --user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /tmp:rw,exec,nosuid,size=128m --memory 896m --pids-limit 96 \
  -v "$HOME/.socratic-compiler:/ipc" socratic-compiler
export VISUALIZER_COMPILER_SOCKET="$HOME/.socratic-compiler/visualizer.sock"
```

Start the API in the same shell. For rootless Docker, map the socket directory to the container user or use Compose. Both server-side execution switches apply in production. Use a trusted personal deployment. The compiler supports arbitrary native programs. Jobs share the worker OS and user, and this setup is unsuitable for hostile multi-tenant submissions.

- Enter a single source file with a top-level Java class containing `public static void main(String[] args)` or a C++ `main`. Standard libraries are available. External dependencies, network access and interactive prompts are outside this workflow. Select **Frequency map** to try prefilled input, or paste your own under **Standard input**.
- Leave **Record playback** checked to capture source-line stops, local values, stacks and memory. Uncheck it and choose **Run program** for a direct run with final output and diagnostics. Direct runs skip the debugger and the step cap.
- Debugger locations represent executable lines, so keep statements on separate lines. Calls inside libraries, optimized or synthetic code, globals, uninitialized variables and thread interleaving may be missing or appear differently. Buffered output may appear only on exit. Use `std::endl` to flush C++ output during playback.
- Memory covers current-frame objects, fields, arrays, common Java collections and STL containers with GDB pretty-printers. Previews are bounded. Pointer addresses can be reused. A successful run can contain types the visualizer cannot expand.
- One job runs at a time. Compilation allows 15 seconds, followed by up to 8 seconds in the UI for execution, including debugger time. Traces stop at 1,000 steps or the snapshot limit. Console output is capped at 32 KiB. Cancel discards the response while the worker finishes or times out.

## Verification

Run `python -m pytest tests/test_visualizer_trace.py tests/test_visualizer_compiled.py` from the backend environment. The compiler integration tests run when the worker socket is present. From the frontend, run `node --experimental-strip-types --test --test-isolation=none e2e/trace-flow.test.mjs` with Node 24 for the replay model. Run `npm run build`, then `npm run preview` with `GRAPH_API_TARGET` set to the local API origin. Use `VISUALIZER_URL=http://127.0.0.1:4173/visualizer python e2e/visualizer.py` with Playwright and Chromium installed. The suite runs self-contained samples on the configured Python server.
