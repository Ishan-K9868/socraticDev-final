/** Bounded educational interpreter for integer algorithms. No eval, transpilation or native processes. */
import type { Node } from 'web-tree-sitter';
import { MAX_STEPS, TIMEOUT_MS, type ExecutionStep, type ExecutionTrace, type Heap } from './types';

type Scalar = number | string | boolean;
type Value = Scalar | Scalar[];
type Env = Map<string, Value>;
type Flow = { kind: 'return' | 'break' | 'continue'; value?: Value } | undefined;
const children = (n: Node) => n.namedChildren.filter((c): c is Node => !!c && !c.isExtra);
const get = (n: Node, name: string) => n.childForFieldName(name);
const first = (n: Node) => children(n)[0];
const fail = (n: Node, reason: string): never => { throw new Error(`Line ${n.startPosition.row + 1} · ${reason}`); };
const field = (n: Node, name: string) => get(n, name) ?? fail(n, 'Expected ' + name);
const line = (n: Node) => n.startPosition.row + 1;

function identifier(node: Node): string {
    if (node.type === 'identifier') return node.text;
    if (node.type === 'pointer_declarator') fail(node, 'Pointers are outside this interpreter.');
    return identifier(get(node, 'declarator') ?? get(node, 'name') ?? first(node) ?? fail(node, 'Expected a name'));
}
const display = (value: Value) => Array.isArray(value)
    ? '[' + value.slice(0, 20).map(x => String(x).slice(0, 32)).join(', ') + (value.length > 20 ? ', …]' : ']')
    : String(value).slice(0, 240);

export function interpret(root: Node, java: boolean): ExecutionTrace {
    const started = performance.now();
    const functions = new Map<string, Node>();
    const identities = new WeakMap<Scalar[], string>();
    const stack: string[] = [];
    const steps: ExecutionStep[] = [];
    const limit = new Error('Recording limit reached');
    let count = 0, ticks = 0, output = '', offset = 0, truncated = false;
    let error: string | undefined;
    let scopes: Env[] = [];

    function tick() {
        if (++ticks > 100000 || performance.now() - started > TIMEOUT_MS) throw limit;
    }
    function record(n: Node, action: ExecutionStep['action'], description: string) {
        if (steps.length >= MAX_STEPS) throw limit;
        const variables: Record<string, string> = Object.create(null);
        const heap: Heap = { roots: Object.create(null), objects: [] };
        const visible = new Map(scopes.flatMap(scope => [...scope]));
        for (const [name, value] of [...visible].slice(0, 32)) {
            variables[name] = display(value);
            if (!Array.isArray(value)) continue;
            if (!identities.has(value)) identities.set(value, String(++count));
            const id = identities.get(value)!;
            const seen = heap.objects.some(o => o.id === id);
            if (!seen && heap.objects.length >= 16) continue;
            heap.roots[name] = id;
            if (!seen) heap.objects.push({
                id, kind: 'array', partial: value.length > 20,
                entries: value.slice(0, 20).map((x, i) => [String(i), String(x).slice(0, 50), null]),
            });
        }
        steps.push({ line: line(n), action, description, variables, heap, callStack: [...stack], output: output.slice(offset) });
        offset = output.length;
    }
    function write(text: string) {
        output += text;
        if (output.length > 32768) { output = output.slice(0, 32768); throw limit; }
    }
    function declare(n: Node, name: string, value: Value) {
        if (name.length > 128 || scopes[scopes.length - 1].size >= 64) throw limit;
        if (scopes[scopes.length - 1].has(name)) fail(n, 'Duplicate variable ' + name);
        scopes[scopes.length - 1].set(name, value);
    }
    function calculate(n: Node, op: string, a: Value, b: Value): Value {
        if (op === '==') return a === b;
        if (op === '!=') return a !== b;
        if (op === '+' && (typeof a === 'string' || typeof b === 'string')) {
            const result = String(a) + String(b);
            if (result.length > 4096) throw limit;
            return result;
        }
        if (typeof a !== 'number' || typeof b !== 'number') return fail(n, 'Expected integer operands');
        if ((op === '/' || op === '%') && !b) fail(n, 'Division by zero');
        switch (op) {
            case '+': return (a + b) | 0;
            case '-': return (a - b) | 0;
            case '*': return Math.imul(a, b);
            case '/': return Math.trunc(a / b) | 0;
            case '%': return a % b;
            case '<': return a < b;
            case '>': return a > b;
            case '<=': return a <= b;
            case '>=': return a >= b;
            case '&': return a & b;
            case '|': return a | b;
            case '^': return a ^ b;
            case '<<': return a << b;
            case '>>': return a >> b;
            default: return fail(n, 'Unsupported operator ' + op);
        }
    }
    function location(n: Node) {
        if (n.type === 'identifier') {
            const key = n.text;
            const scope = [...scopes].reverse().find(s => s.has(key)) ?? fail(n, 'Unknown variable ' + key);
            return { read: () => scope.get(key)!, write: (v: Value) => { scope.set(key, v); } };
        }
        if (n.type !== 'array_access' && n.type !== 'subscript_expression') return fail(n, 'Expected a variable or array cell');
        const array = expr(get(n, 'array') ?? field(n, 'argument'));
        const i = Number(expr(get(n, 'index') ?? first(field(n, 'indices'))));
        if (!Array.isArray(array) || !Number.isInteger(i) || i < 0 || i >= array.length) return fail(n, 'Array index out of bounds');
        return { read: (): Value => array[i], write: (v: Value) => {
            if (Array.isArray(v)) return fail(n, 'Use one-dimensional arrays');
            array[i] = v;
        } };
    }
    function expr(n: Node): Value {
        tick();
        const child = () => first(n) ?? fail(n, 'Expected an expression');
        switch (n.type) {
            case 'condition': case 'condition_clause': case 'parenthesized_expression': case 'argument_list': return expr(child());
            case 'identifier': case 'array_access': case 'subscript_expression': return location(n).read();
            case 'true': return true;
            case 'false': return false;
            case 'decimal_integer_literal': case 'number_literal':
                if (!/^\d+$/.test(n.text) || Number(n.text) > 2147483647) return fail(n, 'Use 32-bit decimal integers');
                return Number(n.text);
            case 'string_literal': case 'char_literal': case 'character_literal':
                try { return JSON.parse('"' + n.text.slice(1, -1) + '"'); }
                catch { return fail(n, 'Unsupported escape sequence'); }
            case 'field_access': {
                const value = expr(field(n, 'object'));
                if (field(n, 'field').text === 'length' && Array.isArray(value)) return value.length;
                return fail(n, 'Unsupported field');
            }
            case 'array_creation_expression': {
                const init = get(n, 'value');
                if (init) return expr(init);
                const size = Number(expr(first(field(n, 'dimensions'))));
                if (!Number.isInteger(size) || size < 0 || size > 2048) return fail(n, 'Array sizes must be between 0 and 2048');
                return Array(size).fill(0);
            }
            case 'array_initializer': case 'initializer_list': return children(n).map(item => {
                const v = expr(item);
                return Array.isArray(v) ? fail(item, 'Use one-dimensional arrays') : v;
            });
            case 'ternary_expression': case 'conditional_expression':
                return expr(field(n, 'condition')) ? expr(field(n, 'consequence')) : expr(field(n, 'alternative'));
            case 'unary_expression': {
                const value = expr(child());
                switch (n.firstChild?.text) {
                    case '!': return !value;
                    case '-': return -Number(value);
                    case '+': return Number(value);
                    default: return fail(n, 'Unsupported unary operator');
                }
            }
            case 'assignment_expression': case 'binary_expression': {
                const left = field(n, 'left'), right = field(n, 'right');
                const op = get(n, 'operator')?.text ?? n.child(1)?.text ?? '';
                if (n.type === 'assignment_expression') {
                    const place = location(left);
                    const value = op === '=' ? expr(right) : calculate(n, op.slice(0, -1), place.read(), expr(right));
                    place.write(value);
                    return value;
                }
                const a = expr(left);
                if (op === '&&') return Boolean(a && expr(right));
                if (op === '||') return Boolean(a || expr(right));
                return calculate(n, op, a, expr(right));
            }
            case 'update_expression': {
                const place = location(child());
                const old = Number(place.read());
                const value = (old + (n.text.includes('++') ? 1 : -1)) | 0;
                place.write(value);
                return n.firstChild?.isNamed ? old : value;
            }
            case 'call_expression': case 'method_invocation': {
                const fn = get(n, 'function') ?? field(n, 'name');
                const name = fn.text;
                const args = children(field(n, 'arguments')).map(expr);
                const obj = get(n, 'object');
                if (obj?.text === 'System.out' && ['print', 'println'].includes(name)) {
                    write(args.map(display).join('') + (name === 'println' ? '\n' : ''));
                    return 0;
                }
                if (fn.type === 'field_expression') {
                    const array = expr(field(fn, 'argument'));
                    const method = field(fn, 'field').text;
                    if (Array.isArray(array)) {
                        if (method === 'size') return array.length;
                        if (method === 'push_back' && args.length === 1 && !Array.isArray(args[0])) {
                            if (array.length >= 2048) throw limit;
                            array.push(args[0]);
                            return 0;
                        }
                        if (method === 'pop_back' && array.length) return array.pop()!;
                    }
                }
                if (obj?.text === 'Arrays' && name === 'toString' && Array.isArray(args[0])) return display(args[0]);
                if (obj) return fail(n, 'Only static calls within the same class are supported');
                return invoke(n, name, args);
            }
            default: return fail(n, 'Unsupported expression · ' + n.type);
        }
    }
    function stream(n: Node) {
        if (['std::cout', 'cout'].includes(n.text)) return;
        if (n.type !== 'binary_expression' || n.child(1)?.text !== '<<') fail(n, 'Expected cout');
        stream(field(n, 'left'));
        const right = field(n, 'right');
        const value = ['std::endl', 'endl'].includes(right.text) ? '\n' : expr(right);
        write(typeof value === 'boolean' ? String(Number(value)) : display(value));
    }
    function statement(n: Node): Flow {
        tick();
        switch (n.type) {
            case 'compound_statement': case 'block': {
                scopes.push(new Map());
                try {
                    for (const item of children(n)) {
                        const flow = statement(item);
                        if (flow) return flow;
                    }
                } finally { scopes.pop(); }
                return;
            }
            case 'else_clause': return statement(first(n));
            case 'return_statement': {
                const value = first(n) ? expr(first(n)) : 0;
                record(n, 'return', 'Return ' + display(value));
                return { kind: 'return', value };
            }
            case 'break_statement': return { kind: 'break' };
            case 'continue_statement': return { kind: 'continue' };
            case 'if_statement': {
                const test = !!expr(field(n, 'condition'));
                record(n, 'condition', test ? 'Take the true branch' : 'Take the false branch');
                const arm = get(n, test ? 'consequence' : 'alternative');
                return arm ? statement(arm) : undefined;
            }
            case 'for_statement': case 'while_statement': case 'for_range_loop': case 'enhanced_for_statement': {
                scopes.push(new Map());
                try {
                    const range = get(n, 'right') ?? get(n, 'value');
                    const values = range && expr(range);
                    if (range && !Array.isArray(values)) fail(n, 'Expected an array or vector');
                    const init = get(n, 'init') ?? get(n, 'initializer');
                    if (init) statement(init);
                    const condition = get(n, 'condition');
                    const update = get(n, 'update');
                    for (let i = 0; ; i++) {
                        if (Array.isArray(values)) {
                            if (i >= values.length) break;
                            scopes[scopes.length - 1].set(identifier(n), values[i]);
                        } else if (condition && !expr(condition)) break;
                        record(n, 'loop', 'Iteration ' + (i + 1));
                        const flow = statement(field(n, 'body'));
                        if (flow?.kind === 'return') return flow;
                        if (flow?.kind === 'break') break;
                        if (update) expr(update);
                    }
                } finally { scopes.pop(); }
                return;
            }
            case 'local_variable_declaration': case 'declaration': {
                const type = field(n, 'type').text;
                for (const decl of n.childrenForFieldName('declarator')) {
                    if (!decl) continue;
                    const value = get(decl, 'value');
                    const size = get(decl, 'size');
                    let initial: Value;
                    if (value?.type === 'argument_list' && type.includes('vector')) {
                        const [length, fill = 0] = children(value).map(expr);
                        if (typeof length !== 'number' || !Number.isInteger(length) || length < 0 || length > 2048
                            || Array.isArray(fill)) return fail(n, 'Invalid vector initializer');
                        initial = Array(length).fill(fill);
                    } else if (value) initial = expr(value);
                    else if (size) {
                        const length = Number(expr(size));
                        if (!Number.isInteger(length) || length < 0 || length > 2048) fail(n, 'Invalid array size');
                        initial = Array(length).fill(0);
                    } else if (type.includes('vector')) initial = [];
                    else return fail(n, 'Initialize variables when declaring them');
                    if (!java && Array.isArray(initial) && !decl.text.startsWith('&')) initial = [...initial];
                    declare(n, identifier(decl), initial);
                }
                record(n, 'assign', 'Initialize variables');
                return;
            }
            case 'expression_statement': case 'assignment_expression': case 'update_expression': {
                const e = n.type === 'expression_statement' ? first(n) : n;
                if (!e) return;
                if (!java && /^(std::)?cout\s*<</.test(e.text)) stream(e);
                else expr(e);
                const printed = output.length > offset;
                record(n, printed ? 'execute' : 'assign', printed ? 'Write to console' : 'Update values');
                return;
            }
            default: return fail(n, 'Unsupported statement · ' + n.type);
        }
    }
    function invoke(site: Node, name: string, args: Value[]): Value {
        if (stack.length >= 64) throw limit;
        const fn = functions.get(name) ?? fail(site, 'Expected a definition for ' + name);
        const params = children(field(get(fn, 'declarator') ?? fn, 'parameters'));
        if (params.length !== args.length) fail(site, 'Check argument count for ' + name);
        const outer = scopes;
        scopes = [new Map()];
        stack.push(name);
        try {
            params.forEach((param, i) => {
                const v = args[i];
                const copy = !java && param.text.includes('vector') && !param.text.includes('&');
                declare(param, identifier(param), copy && Array.isArray(v) ? [...v] : v);
            });
            record(fn, 'call', 'Enter ' + name);
            // Capture the final frame before releasing its locals on implicit return.
            const body = field(fn, 'body');
            for (const part of children(body)) {
                const flow = statement(part);
                if (flow?.kind === 'return') return flow.value ?? 0;
                if (flow) fail(part, 'Expected a loop around this statement');
            }
            record(body.lastChild ?? body, 'return', 'Leave ' + name);
            return 0;
        } finally {
            stack.pop();
            scopes = outer;
        }
    }

    try {
        if (root.hasError) fail(root.descendantsOfType('ERROR')[0] ?? root, 'Check the program syntax');
        for (const fn of root.descendantsOfType(java ? 'method_declaration' : 'function_definition')) {
            if (!fn) continue;
            const name = identifier(fn);
            if (functions.has(name)) fail(fn, 'Overloaded functions are outside this interpreter');
            functions.set(name, fn);
        }
        const main = functions.get('main') ?? fail(root, 'Add a main function');
        invoke(main, 'main', java && children(field(main, 'parameters')).length ? [[]] : []);
    } catch (e) {
        if (e === limit) truncated = true;
        else error = e instanceof Error ? e.message : 'Cannot trace this program';
    }
    return { steps, finalOutput: output, error, meta: {
        engine: java ? 'Java subset' : 'C++ subset', truncated,
        limits: { max_steps: MAX_STEPS, timeout_ms: TIMEOUT_MS }, duration_ms: Math.round(performance.now() - started),
    } };
}
