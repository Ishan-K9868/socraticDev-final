import runtimeSource from '@micropython/micropython-webassembly-pyscript/micropython.mjs?raw';
import wasm from '@micropython/micropython-webassembly-pyscript/micropython.wasm?url';
import runner from './python.worker.js?raw';
import type { TDDExample } from '../examples';

export interface TestResult {
    pass: boolean;
    actual: string;
}

// MicroPython exposes a JS bridge, so the worker must NOT inherit the app origin.
// Only the fixed bootstrap is HTML. Code and tests travel as structured data.
// Classic blob workers also work in opaque frames that reject ES module
// workers. Adapt the pinned Emscripten wrapper, leaving the WASM unchanged.
const workerSource =
    runtimeSource
        .split('import.meta.url')
        .join('self.location.href')
        .replace('export default _createMicroPythonModule;', '')
        .replace('export async function', 'async function') +
    '\n' +
    runner;

const bootstrap = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src blob:">
<script>
onmessage = ({data, ports}) => {
    const channel = ports[0];
    const worker = new Worker(URL.createObjectURL(new Blob([data.source], {type: 'text/javascript'})));
    worker.onerror = e => channel.postMessage({error:e.message || 'Python could not start in this browser.'});
    worker.onmessage = e => channel.postMessage(e.data);
    worker.postMessage({...data.request, url: URL.createObjectURL(new Blob([data.bytes], {type:'application/wasm'}))});
};
</script>`;

export async function evaluateTddTests(program: string, cases: TDDExample['testCases'], signal: AbortSignal) {
    const response = await fetch(wasm, { signal });
    if (!response.ok) throw Error('Python is unavailable. Try again when connected.');
    const bytes = await response.arrayBuffer();
    signal.throwIfAborted();
    return new Promise<TestResult[]>((resolve, reject) => {
        const frame = document.createElement('iframe');
        const channel = new MessageChannel();
        const timeout = window.setTimeout(
            () => stop('Time limit reached. Check for a loop that never ends.'),
            5000
        );
        function abort() {
            stop('Run cancelled');
        }
        function stop(message?: string) {
            clearTimeout(timeout);
            signal.removeEventListener('abort', abort);
            channel.port1.close();
            frame.remove();
            if (message) reject(Error(message));
        }
        signal.addEventListener('abort', abort);
        channel.port1.onmessage = ({ data }) => {
            if (
                !Array.isArray(data?.results) ||
                data.results.length !== cases.length ||
                !data.results.every(
                    (r: TestResult) => typeof r?.pass === 'boolean' && typeof r.actual === 'string'
                )
            ) {
                stop(typeof data?.error === 'string' ? data.error : 'Unexpected Python response');
                return;
            }
            stop();
            resolve(data.results);
        };
        frame.hidden = true;
        frame.sandbox.add('allow-scripts');
        frame.onload = () =>
            frame.contentWindow?.postMessage(
                {
                    source: workerSource,
                    bytes,
                    request: { program, cases },
                },
                '*',
                [bytes, channel.port2]
            );
        frame.srcdoc = bootstrap;
        document.body.appendChild(frame);
    });
}
