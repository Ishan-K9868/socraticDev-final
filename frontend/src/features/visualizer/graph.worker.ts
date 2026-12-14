import { interpret } from './classroom';
import { Parser, Language, type Node } from 'web-tree-sitter';
import core from 'web-tree-sitter/tree-sitter.wasm?url';
import python from 'tree-sitter-wasms/out/tree-sitter-python.wasm?url';
import javascript from 'tree-sitter-wasms/out/tree-sitter-javascript.wasm?url';
import typescript from 'tree-sitter-wasms/out/tree-sitter-typescript.wasm?url';
import java from 'tree-sitter-wasms/out/tree-sitter-java.wasm?url';
import c from 'tree-sitter-wasms/out/tree-sitter-c.wasm?url';
import cpp from 'tree-sitter-wasms/out/tree-sitter-cpp.wasm?url';
import csharp from 'tree-sitter-wasms/out/tree-sitter-c_sharp.wasm?url';
import go from 'tree-sitter-wasms/out/tree-sitter-go.wasm?url';
import rust from 'tree-sitter-wasms/out/tree-sitter-rust.wasm?url';
import ruby from 'tree-sitter-wasms/out/tree-sitter-ruby.wasm?url';
import type { CallGraph, GraphNode, GraphEdge, LanguageId } from './types';

const grammars = { python, javascript, typescript, java, c, cpp, csharp, go, rust, ruby };
const functions = new Set(['function_definition', 'function_declaration', 'function_item',
    'method', 'singleton_method', 'method_definition', 'method_declaration', 'constructor_declaration',
    'local_function_statement', 'generator_function_declaration']);
const classes = new Set(['class_definition', 'class_declaration', 'class_specifier', 'class', 'struct_specifier', 'impl_item']);
const calls = new Set(['call', 'call_expression', 'method_invocation', 'invocation_expression',
    'object_creation_expression', 'new_expression', 'macro_invocation']);
const imports = new Set(['import_statement', 'import_from_statement', 'import_declaration', 'preproc_include',
    'use_declaration', 'using_directive']);
const field = (node: Node, key: string) => node.childForFieldName(key)?.text;
const shortName = (name: string) => name.split(/\.|::|->/).pop() || name;

function definition(node: Node) {
    if (classes.has(node.type)) return field(node, 'name') || field(node, 'type');
    if (['arrow_function', 'function_expression', 'lambda', 'function'].includes(node.type)) {
        const parent = node.parent;
        if (parent && ['variable_declarator', 'pair', 'assignment', 'assignment_expression'].includes(parent.type)) {
            return field(parent, 'name') || field(parent, 'key') || field(parent, 'left');
        }
    }
    if (!functions.has(node.type)) return;
    let decl = node;
    while (decl.childForFieldName('declarator')) decl = decl.childForFieldName('declarator')!;
    return field(node, 'name') || (decl !== node ? decl.text : undefined);
}

function graph(root: Node, language: LanguageId): CallGraph {
    const file: GraphNode = { id: 'file', type: 'module', name: 'Program', line: 1 };
    const nodes = [file];
    const edges = new Map<string, GraphEdge>();
    const scopes = new Map<string, GraphNode>();
    const references: Array<{ owner: GraphNode; name: string; type: GraphEdge['type']; line: number }> = [];
    const symbols = new Map<string, GraphNode[]>();
    const external = new Map<string, GraphNode>();
    let truncated = false;

    function connect(from: string, to: string, type: GraphEdge['type'], line: number) {
        const key = [from, to, type].join('/');
        if (edges.has(key)) return;
        if (edges.size >= 240) { truncated = true; return; }
        edges.set(key, { from, to, type, label: String(line) });
    }

    function visit(node: Node, owner: GraphNode, depth: number) {
        const line = node.startPosition.row + 1;
        if (node.isError || node.isMissing) throw new Error(`Check the syntax on line ${line} near “${node.text.slice(0, 35) || node.type}”.`);
        if (depth > 300) throw new Error('Nesting exceeds the graph limit. Try a smaller snippet.');
        const name = definition(node);
        if (name) {
            if (nodes.length >= 120) { truncated = true; return; }
            const type = classes.has(node.type) ? 'class' : owner.type === 'class' || node.type === 'method_declaration' ? 'method' : 'function';
            const symbol = { id: 's' + node.startIndex, name, line, type, endLine: node.endPosition.row + 1 } satisfies GraphNode;
            const key = shortName(name);
            const list = symbols.get(key) || [];
            list.push(symbol);
            symbols.set(key, list);
            scopes.set(symbol.id, owner);
            nodes.push(symbol);
            if (owner.type === 'class') connect(owner.id, symbol.id, 'uses', line);
            owner = symbol;
            const base = field(node, 'superclasses') || field(node, 'superclass') || node.namedChildren.find(child => child?.type === 'class_heritage')?.text;
            if (base) for (const parent of base.replace(/^extends\s+|[()]/g, '').split(',')) {
                if (parent.trim()) references.push({ owner, name: parent.trim(), type: 'extends', line });
            }
        } else if (calls.has(node.type)) {
            const target = field(node, 'function') || field(node, 'method') || field(node, 'name')
                || field(node, 'constructor') || field(node, 'type') || field(node, 'macro');
            const receiver = field(node, 'object') || field(node, 'receiver');
            if (target) references.push({ owner, name: receiver ? receiver + '.' + target : target, type: 'calls', line });
        } else if (imports.has(node.type)) {
            const target = field(node, 'source') || field(node, 'module_name') || field(node, 'path')
                || node.text.replace(/^(import|using|use)\s+|;$/g, '').trim();
            if (target) references.push({ owner, name: target.slice(0, 90), type: 'imports', line });
        }
        for (const child of node.children) {
            if (child && (child.isNamed || child.isMissing)) visit(child, owner, depth + 1);
        }
    }
    visit(root, file, 0);

    // Resolve forward and recursive calls against the nearest lexical scope.
    // Avoid guessing which class owns an arbitrary receiver or overloaded method.
    for (const { owner, name, type, line } of references) {
        const key = shortName(name);
        const choices = symbols.get(key) || [];
        let target: GraphNode | undefined;
        if (type !== 'imports') {
            const qualifier = name.slice(0, name.length - key.length).replace(/(\.|::|->)$/, '');
            if (qualifier && !['self', 'this', 'cls', 'Self'].includes(qualifier)) {
                const matches = choices.filter(n => scopes.get(n.id)?.name === qualifier || n.name === name);
                if (matches.length === 1) target = matches[0];
            } else {
                let scope: GraphNode | undefined = owner;
                while (scope) {
                    const current: GraphNode = scope;
                    const matches = choices.filter(n => scopes.get(n.id) === current);
                    if (matches.length === 1) target = matches[0];
                    if (matches.length) break;
                    scope = scopes.get(current.id);
                }
            }
        }
        if (!target) {
            const id = (type === 'imports' ? 'module:' : 'external:') + name;
            target = external.get(id);
            if (!target) {
                if (nodes.length >= 120) { truncated = true; continue; }
                target = { id: 'x' + external.size, type: type === 'imports' ? 'module' : 'function', name: name.slice(0, 100), line: null };
                external.set(id, target);
                nodes.push(target);
            }
        }
        connect(owner.id, target.id, type, line);
    }
    // A file with no top-level expressions has no executable entry node.
    if (nodes.length > 1 && !Array.from(edges.values()).some(e => e.from === file.id)) nodes.shift();
    return { nodes, edges: Array.from(edges.values()), meta: {
        engine: 'Tree-sitter · ' + language, truncated, limits: { max_steps: 120, timeout_ms: 0 }, duration_ms: Math.round(performance.now()),
    } };
}

self.onmessage = async ({ data }: MessageEvent<{ code: string; mode: string; language: LanguageId }>) => {
    try {
        await Parser.init({ locateFile: () => core });
        const parser = new Parser();
        parser.setLanguage(await Language.load(grammars[data.language]));
        const tree = parser.parse(data.code);
        if (!tree) throw new Error('Unable to parse this snippet.');
        self.postMessage({ result: data.mode === 'execution' ? interpret(tree.rootNode, data.language === 'java') : graph(tree.rootNode, data.language) });
    } catch (e) {
        self.postMessage({ error: e instanceof Error ? e.message : 'Could not load this grammar.' });
    }
};
