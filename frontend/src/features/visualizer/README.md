# Code Visualizer

Open `/visualizer`. The checkout example starts with a local graph. Select a node to highlight its definition or follow a caller in the inspector. Choose **Execution trace** and **Run trace** to execute a snippet. Ctrl or Cmd + Enter runs the current mode in the editor.

| Languages | Call graph | Playback |
| --- | --- | --- |
| Python | Local Tree-sitter | CPython on the configured API |
| JavaScript and TypeScript | Local Tree-sitter | QuickJS in a disposable browser worker |
| Java, C, C++, C#, Go, Rust and Ruby | Local Tree-sitter | Graph only |

The editor keeps one draft per language while the page stays mounted. No source code is saved to the learning event log. Switching languages never runs a program. Python execution sends source to the configured server. Keep credentials out of snippets.

## Reading a trace

- Use the slider, arrows or first and last controls. Space toggles playback when focus is outside an input or button. Step over skips deeper frames. Step out moves up a frame.
- Click a line in the editor to jump to its next recorded visit, wrapping to the first. Select a variable name to inspect previous observations across frames. The history includes the frame name and jumps to earlier steps.
- Python line events capture locals before the line executes. JavaScript probes record assignments after updates, function entries, loop iterations and conditions. A return probe precedes evaluation of the expression. Playback uses recorded snapshots and cannot undo side effects.
- The console accumulates recorded output. The final event includes any remaining text. A cap or runtime error may produce a partial trace.

## Boundaries and maintenance

`graph.worker.ts` loads one grammar and walks the syntax tree. It collects definitions before linking calls, resolves lexical names and shows unresolved targets as external. Recursion has a loop badge. Dashed edges indicate imports, membership or inheritance. This single-file approximation cannot infer runtime dispatch, callback targets, overloads or cross-file aliases reliably. Graphs stop at 120 nodes or 240 edges.

`trace.worker.ts` transforms synchronous JavaScript with Babel and runs it inside a QuickJS WebAssembly context. TypeScript types are erased without type checking. The guest has no browser or Node bindings. Use self-contained programs without imports, async functions or generators. Object displays are bounded previews. Instrumentation can affect unusual scope, proxy and reflection behavior. QuickJS limits include a 24 MiB heap, a 512 KiB stack and a three-second interrupt budget. A separate worker deadline covers loading and transformation. Large grammars and the JS tracer are fetched on demand.

The Python trace endpoint uses the existing execution policy, a restricted built-in set and a subprocess timeout. The server allows two concurrent traces per API worker. A subprocess with restricted built-ins is insufficient isolation for hostile code. Before wider public execution, run Python in disposable OS-isolated environments without network access or secrets, and enforce authentication and resource quotas. Cancelling a Python request discards the client result. The server may continue up to its execution limit.

UI defaults are 50,000 source characters, 1,000 recorded steps, 32,768 output characters and a three-second execution budget. The server can impose tighter limits.

## Verification

Run `python -m pytest tests/test_visualizer_trace.py` from the backend environment. From the frontend, run `npm run build`, then `npm run preview` with `GRAPH_API_TARGET` set to the local API origin. Use `VISUALIZER_URL=http://127.0.0.1:4173/visualizer python e2e/visualizer.py` with Playwright and Chromium installed. The suite runs self-contained samples on the configured Python server.
