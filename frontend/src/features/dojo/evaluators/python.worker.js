// Appended to the MicroPython ES module inside an opaque-origin, disposable worker.
self.onmessage = async ({ data: { program, cases, url } }) => {
    try {
        const runtime = await loadMicroPython({ url, stdout() {}, stderr() {} });
        runtime.runPython(program);
        const results = cases.map(({ input, expectedOutput }) => {
            try {
                runtime.runPython('_actual = ' + input + '\n_expected = ' + expectedOutput);
                runtime.runPython('_shown = repr(_actual)[:240]');
                const actual = runtime.globals.get('_shown');
                runtime.runPython('_passed = type(_actual) is type(_expected) and _actual == _expected');
                const pass = runtime.globals.get('_passed');
                return { pass, actual };
            } catch (error) {
                return { pass: false, actual: String(error).slice(-240) };
            }
        });
        postMessage({ results });
    } catch (error) {
        postMessage({ error: String(error).slice(-500) });
    }
};
