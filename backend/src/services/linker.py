"""Static links. Never read the host filesystem or execute uploaded code."""
import ast
import json
import posixpath as path
from collections import defaultdict
from ..models.base import (
    EntityType as E,
    RelationshipType as R,
    CodeRelationship,
    Language,
)


def edge(source, target, kind, **metadata):
    return CodeRelationship(
        source_id=source.id,
        target_id=target if isinstance(target, str) else target.id,
        relationship_type=kind,
        metadata=metadata,
    )


def text(n):
    return n.text.decode("utf8") if n else ""


def imports(n, lang):
    if lang == Language.PYTHON:
        try:
            stmt = ast.parse(text(n)).body[0]
        except (SyntaxError, ValueError, IndexError):
            return
        if isinstance(stmt, ast.ImportFrom):
            yield "." * stmt.level + (stmt.module or ""), {
                a.asname or a.name: a.name for a in stmt.names
            }
        elif isinstance(stmt, ast.Import):
            for a in stmt.names:
                yield a.name, {a.asname or a.name: "*"}
    elif lang == Language.JAVA:
        yield text(n).rstrip(";").split()[-1], {}
    else:
        module = text(n.child_by_field_name("source")).strip("'\"")
        names = {}
        for clause in n.named_children:
            if clause.type != "import_clause":
                continue
            for child in clause.named_children:
                if child.type == "identifier":
                    names[text(child)] = "default"
                if child.type == "namespace_import":
                    names[text(child.named_children[-1])] = "*"
                if child.type == "named_imports":
                    for item in child.named_children:
                        name = text(item.child_by_field_name("name"))
                        if name:
                            names[
                                text(item.child_by_field_name("alias")) or name
                            ] = name
        if module:
            yield module, names


def syntax_links(tree, entities, lang):
    """Bind calls to lexical scopes while traversing the original byte ranges."""
    file = next((e for e in entities if e.entity_type == E.FILE), None)
    if not file:
        return []
    by_line = defaultdict(list)
    for e in entities:
        by_line[e.start_line].append(e)
    symbols = defaultdict(list)
    links = []
    pending = []
    parameters = defaultdict(set)
    claimed = set()
    stack = [(tree.root_node, file, ())]
    while stack:
        n, owner, scopes = stack.pop()
        line = n.start_point[0] + 1
        typ = n.type
        if typ in (
            "function_definition",
            "method_declaration",
            "function_declaration",
            "method_definition",
            "arrow_function",
            "class_definition",
            "class_declaration",
        ):
            name = text(
                (n.parent if typ == "arrow_function" else n).child_by_field_name("name")
            )
            kind = E.CLASS if typ.startswith("class") else E.FUNCTION
            start = n.parent.start_point[0] + 1 if typ == "arrow_function" else line
            match = next(
                (
                    e
                    for e in by_line[start]
                    if e.entity_type == kind
                    and e.id not in claimed
                    and name
                    and (
                        e.metadata.get("original_name") == name
                        or e.name == name
                        or e.name.startswith(name + "(")
                        or e.name.startswith(name + "_L")
                    )
                ),
                None,
            )
            if match:
                claimed.add(match.id)
                params = n.child_by_field_name("parameters") or n.child_by_field_name(
                    "parameter"
                )
                if params:
                    for arg in (
                        [params]
                        if params.type == "identifier"
                        else params.named_children
                    ):
                        ident = (
                            arg.child_by_field_name("pattern")
                            or arg.child_by_field_name("name")
                            or arg
                        )
                        parameters[match.id].add(text(ident).split(":")[0].strip())
                if owner is not file:
                    match.metadata["enclosing_id"] = owner.id
                symbols[owner.id, name].append(match)
                if (
                    owner is file
                    and n.parent.type == "export_statement"
                    and any(c.type == "default" for c in n.parent.children)
                ):
                    match.metadata["default_export"] = True
                scopes = (*scopes, owner)
                owner = match
        elif typ in (
            "import_statement",
            "import_from_statement",
            "import_declaration",
            "export_statement",
        ):
            imp = next((e for e in by_line[line] if e.entity_type == E.IMPORT), None)
            for module, names in imports(n, lang):
                if not module:
                    continue
                if imp:
                    imp.metadata.update(
                        module_name=module, imported_names=list(names.values())
                    )
                links.append(
                    edge(
                        file,
                        "external:" + module,
                        R.IMPORTS,
                        module=module,
                        line=line,
                        bindings=names,
                        import_id=imp.id if imp else None,
                    )
                )
        elif typ in ("call", "call_expression", "method_invocation"):
            name = text(
                n.child_by_field_name("function") or n.child_by_field_name("name")
            )
            obj = text(n.child_by_field_name("object"))
            if obj:
                name = obj + "." + name
            if name in ("require", "import") and lang in (
                Language.JAVASCRIPT,
                Language.TYPESCRIPT,
            ):
                args = n.child_by_field_name("arguments")
                if (
                    args
                    and args.named_children
                    and args.named_children[0].type == "string"
                ):
                    module = text(args.named_children[0])[1:-1]
                    links.append(
                        edge(
                            file,
                            "external:" + module,
                            R.IMPORTS,
                            module=module,
                            line=line,
                        )
                    )
            elif name and len(name) < 200:
                pending.append((owner, scopes, name, line, R.CALLS))
                args = n.child_by_field_name("arguments")
                if args and name.rsplit(".", 1)[-1] in (
                    "map",
                    "filter",
                    "reduce",
                    "forEach",
                    "some",
                    "every",
                    "sort",
                    "flatMap",
                    "find",
                ):
                    first = next(iter(args.named_children), None)
                    if first and first.type == "identifier":
                        pending.append((owner, scopes, text(first), line, R.USES))
        stack.extend((child, owner, scopes) for child in reversed(n.named_children))
    for caller, scopes, name, line, kind in pending:
        if any(
            name.split(".")[0] in parameters[s.id] for s in (*scopes, caller)
        ) and not name.startswith(("self.", "cls.")):
            continue
        target = []
        for scope in reversed((*scopes, caller)):
            key = name
            if scope.entity_type == E.CLASS:
                if name.startswith(("this.", "self.", "cls.")):
                    key = name.split(".", 1)[1]
                elif lang != Language.JAVA:
                    continue
            target = symbols.get((scope.id, key), [])
            if target:
                break
        if len(target) == 1:
            links.append(edge(caller, target[0], kind, line=line, resolution="lexical"))
        elif not target and caller is not file:
            caller.metadata.setdefault("_pending_calls", []).append(
                (name, line, kind.value)
            )
    return links


def norm(s):
    return path.normpath(s.replace("\\", "/"))


def aliases(files):
    result = {}
    for name, content in files:
        if path.basename(norm(name)) not in ("tsconfig.json", "jsconfig.json"):
            continue
        try:
            options = json.loads(content).get("compilerOptions", {})
            base = path.dirname(norm(name))
            for alias, targets in options.get("paths", {}).items():
                if isinstance(targets, list):
                    for target in targets:
                        if isinstance(target, str):
                            result.setdefault(base, []).append(
                                (
                                    alias,
                                    path.join(base, options.get("baseUrl", ""), target),
                                )
                            )
        except (ValueError, AttributeError, TypeError, RecursionError):
            continue
    return result


def resolve(source, module, paths, configs):
    folder = path.dirname(norm(source.file_path))
    if source.language == Language.PYTHON:
        dots = len(module) - len(module.lstrip("."))
        root = folder if dots else ""
        # A package may live under a service directory in a monorepo.
        if not dots:
            prefix = folder
            while (
                prefix
                and prefix != path.dirname(prefix)
                and path.join(prefix, "__init__.py") in paths
            ):
                prefix = path.dirname(prefix)
            if prefix != folder:
                root = prefix
        base = path.join(
            root, *([".."] * max(0, dots - 1)), module[dots:].replace(".", "/")
        )
        candidates = [base + ".py", path.join(base, "__init__.py")]
        if not dots and root:
            top = module.replace(".", "/")
            candidates.extend([top + ".py", path.join(top, "__init__.py")])
    elif source.language == Language.JAVA:
        unit = module.replace(".", "/") + ".java"
        candidates = [unit]
        for prefix in ("src/main/java/", "src/test/java/", "src/"):
            if prefix in norm(source.file_path):
                candidates.insert(
                    0, norm(source.file_path).split(prefix, 1)[0] + prefix + unit
                )
                break
    else:
        bases = []
        if module.startswith("."):
            bases.append(path.join(folder, module))
        else:
            for root in sorted(configs, key=len, reverse=True):
                if root and folder != root and not folder.startswith(root + "/"):
                    continue
                for alias, target in configs[root]:
                    if alias == module:
                        bases.append(target)
                    elif alias.endswith("*") and module.startswith(alias[:-1]):
                        bases.append(target.replace("*", module[len(alias) - 1 :]))
                break
        candidates = []
        for base in bases:
            candidates.append(base)
            if base.endswith(".js"):
                candidates.extend([base[:-3] + ext for ext in (".ts", ".tsx")])
            for suffix in ("", "/index"):
                candidates.extend(
                    base + suffix + ext for ext in (".ts", ".tsx", ".js", ".jsx")
                )
    for candidate in candidates:
        if norm(candidate) in paths:
            return paths[norm(candidate)]
    return None


def link_project(entities, relationships, files):
    paths = {norm(e.file_path): e for e in entities if e.entity_type == E.FILE}
    by_id = {e.id: e for e in entities}
    symbols = defaultdict(list)
    configs = aliases(files)
    bindings = defaultdict(list)
    result = []
    referenced = set()
    for e in entities:
        if e.entity_type in (E.CLASS, E.FUNCTION, E.VARIABLE) and not e.metadata.get(
            "enclosing_id"
        ):
            symbols[norm(e.file_path), e.name].append(e)
            if e.metadata.get("default_export"):
                symbols[norm(e.file_path), "default"].append(e)
    records = []
    for r in relationships:
        if r.relationship_type != R.IMPORTS:
            result.append(r)
            continue
        meta = r.metadata
        module = meta.get("module") or r.target_id.removeprefix("external:")
        referenced.add((r.source_id, module))
        records.append((by_id.get(r.source_id), module, meta))
    for e in entities:
        if e.entity_type != E.IMPORT:
            continue
        file = paths.get(norm(e.file_path))
        mod = e.metadata.get("module_name")
        if file and mod and (file.id, mod) not in referenced:
            records.append(
                (
                    file,
                    mod,
                    dict(
                        line=e.start_line,
                        import_id=e.id,
                        bindings={x: x for x in e.metadata.get("imported_names", [])},
                    ),
                )
            )
    for file, module, meta in records:
        if not file:
            continue
        target = resolve(file, module, paths, configs)
        names = meta.get("bindings", {})
        line = meta.get("line")
        imp = by_id.get(meta.get("import_id"))
        submodules = 0
        for local, original in names.items():
            dest = target
            if (
                file.language == Language.PYTHON
                and original != "*"
                and (not target or target.name == "__init__.py")
            ):
                sub = resolve(
                    file,
                    module + ("" if module.endswith(".") else ".") + original,
                    paths,
                    configs,
                )
                if sub:
                    dest = sub
                    original = "*"
                    submodules += 1
                    result.append(
                        edge(
                            file,
                            sub,
                            R.IMPORTS,
                            line=line,
                            module=module,
                            resolution="submodule",
                        )
                    )
            if not dest:
                continue
            bindings[file.id, local].append((norm(dest.file_path), original))
            matches = symbols.get((norm(dest.file_path), original), [])
            if imp and len(matches) == 1:
                result.append(edge(imp, matches[0], R.USES, line=line))
        if submodules and submodules == len(names):
            continue
        if target:
            result.append(
                edge(
                    file, target, R.IMPORTS, module=module, line=line, resolution="path"
                )
            )
        elif module.startswith((".", "@/")):
            file.metadata.setdefault("unresolved", []).append(module)
        else:
            result.append(
                edge(
                    file,
                    "external:" + module,
                    R.IMPORTS,
                    module=module,
                    line=line,
                    resolution="package_candidate",
                )
            )
    for caller in entities:
        pending = caller.metadata.pop("_pending_calls", [])
        if not pending:
            continue
        file = paths.get(norm(caller.file_path))
        if not file:
            continue
        for name, line, kind in pending:
            local, _, member = name.rpartition(".")
            possible = bindings.get((file.id, local or name), [])
            if len(possible) != 1:
                continue
            dest, original = possible[0]
            if local and original != "*":
                continue
            matches = symbols.get((dest, member if local else original), [])
            if len(matches) == 1:
                result.append(
                    edge(caller, matches[0], R(kind), line=line, resolution="import")
                )
    unique = {}
    for r in result:
        unique.setdefault((r.source_id, r.target_id, r.relationship_type), r)
    return list(unique.values())
