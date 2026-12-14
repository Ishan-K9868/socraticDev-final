# Code Visualizer

Open `/visualizer`. The checkout example starts with a local graph. Select a node to highlight its definition or follow a caller in the inspector. Choose **Execution trace** and **Run trace** to execute a snippet. Ctrl or Cmd + Enter runs the current mode in the editor.

| Languages | Call graph | Playback |
| --- | --- | --- |
| Python | Local Tree-sitter | CPython on the configured API |
| JavaScript and TypeScript | Local Tree-sitter | QuickJS in a disposable browser worker |
| Java and C++ | Local Tree-sitter | Local interpreter for a learning subset |
| C, C#, Go, Rust and Ruby | Local Tree-sitter | Graph only |

The editor keeps one draft per language while the page stays mounted. No source code is saved to the learning event log. Switching languages never runs a program. Python execution sends source to the configured server. Keep credentials out of snippets.

## Reading a trace

- Use the slider, arrows or first and last controls. Space toggles playback when focus is outside an input or button. Step over skips deeper frames. Step out moves up a frame.
- Click a line in the editor to jump to its next recorded visit, wrapping to the first. Select a variable name to inspect previous observations across frames. The history includes the frame name and jumps to earlier steps.
- Python line events capture locals before the line executes. JavaScript probes record assignments after updates, function entries, loop iterations and conditions. A return probe precedes evaluation of the expression. Playback uses recorded snapshots and cannot undo side effects.
- The console accumulates recorded output. The final event includes any remaining text. A cap or runtime error may produce a partial trace.

## Investigating a program

**Memory** displays a snapshot of the current frame. Try Insertion sort, Linked list or Binary tree. Matching @ numbers identify the same object, including aliases and cycles. Use Prev and Next to skip frames without objects. Orange indicates a new or changed field relative to the preceding snapshot. An object leaving the frame can disappear from this view without being destroyed. Each snapshot displays at most 16 objects and 20 fields per object.

**Live graph** overlays recorded calls on the single-file graph. The count beside a function is the number of entries through the current step. A green link has been taken, and an animated edge follows the active stack. Selecting a function jumps to its next visit. Anonymous functions and ambiguous names may share a card.

**Predict** creates up to four numeric questions and an output question from the recording. An explanation follows each choice. Completed rounds record a score in local learning analytics. The Dojo hub links to `/visualizer?practice=predict` with JavaScript selected. Opening the link does not execute the draft. Quiz results are practice data and do not grant competitive XP.

## Boundaries and maintenance

`graph.worker.ts` loads one grammar and walks the syntax tree. It collects definitions before linking calls, resolves lexical names and shows unresolved targets as external. Recursion has a loop badge. Dashed edges indicate imports, membership or inheritance. This single-file approximation cannot infer runtime dispatch, callback targets, overloads or cross-file aliases reliably. Graphs stop at 120 nodes or 240 edges.

`trace.worker.ts` transforms synchronous JavaScript with Babel and runs it inside a QuickJS WebAssembly context. TypeScript types are erased without type checking. The guest has no browser or Node bindings. Use self-contained programs without imports, async functions or generators. Object displays are bounded previews. Instrumentation can affect unusual scope, proxy and reflection behavior. QuickJS limits include a 24 MiB heap, a 512 KiB stack and a three-second interrupt budget. A separate worker deadline covers loading and transformation. Large grammars and the JS tracer are fetched on demand.

Java and C++ playback uses `classroom.ts`, a bounded syntax-tree interpreter running in the local parser worker. Use a single file with a main entry point, functions, decimal integers, booleans, simple strings, control flow and one-dimensional arrays. The C++ subset also supports basic vectors. Examples include recursion and insertion sort. This is a teaching interpreter with simplified semantics. It does not perform compiler type checking or reproduce JVM or native execution. Avoid floating point, overflow, pointers, custom types, overloads, external libraries and concurrency. Unsupported syntax can stop playback or behave differently from a compiler.

Python traces require Linux, libseccomp.so.2 and kernel support for seccomp filters. `visualizer_runner.py` is executed in a fresh isolated CPython process with a clean environment and a narrow syscall allowlist. The runner drops root privileges, preloads allowed modules, constrains CPU time, address space, file size and descriptors, and blocks file opening, networking and process creation before compiling user code. Failure to apply the policy blocks execution. Use the Linux backend container on other operating systems. The server permits two concurrent traces per API worker and enforces an eight MiB snapshot budget. Cancelling discards the client result. The server may continue up to its execution limit.

The worker shares the host kernel. Require suitable authentication and external rate limits before internet exposure. Keep the existing API execution flags disabled in environments where the risk is unacceptable.

UI defaults are 50,000 source characters, 1,000 recorded steps, 32,768 output characters and a three-second execution budget. The server can impose tighter limits.

## Verification

Run `python -m pytest tests/test_visualizer_trace.py` from the backend environment. From the frontend, run `npm run build`, then `npm run preview` with `GRAPH_API_TARGET` set to the local API origin. Use `VISUALIZER_URL=http://127.0.0.1:4173/visualizer python e2e/visualizer.py` with Playwright and Chromium installed. The suite runs self-contained samples on the configured Python server.
