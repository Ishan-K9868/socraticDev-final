"""Standalone CPython guest. Loaded as source by the analyzer with python -I -S."""

import dis
import io
import json
import sys

from contextlib import redirect_stdout, redirect_stderr

allowed_imports = {
    "math", "itertools", "functools", "collections", "statistics", "random"
}

def confine():
    """Preload the standard library, drop privileges and lock down the guest before compile()."""
    import ctypes as c
    import errno
    import os
    import resource

    for name in allowed_imports:
        __import__(name)
    if os.geteuid() == 0:
        os.setgroups([])
        os.setgid(65534)
        os.setuid(65534)
    cpu = max(1, timeout_ms // 1000 + 1)
    resource.setrlimit(resource.RLIMIT_CPU, (cpu, cpu + 1))
    resource.setrlimit(resource.RLIMIT_AS, (256 << 20, 256 << 20))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (12 << 20, 12 << 20))

    # Default-deny at the kernel boundary, including filesystem access, sockets,
    # process creation, signalling other processes, tracing and executable launch.
    lib = c.CDLL("libseccomp.so.2")
    resource.setrlimit(resource.RLIMIT_NOFILE, (3, 3))
    if c.CDLL(None).prctl(38, 1, 0, 0, 0) != 0:  # PR_SET_NO_NEW_PRIVS
        raise RuntimeError("Cannot restrict privileges")
    lib.seccomp_init.restype = c.c_void_p
    ctx = c.c_void_p(lib.seccomp_init(0x00050000 | errno.EPERM))
    if not ctx:
        raise RuntimeError("Cannot initialize isolation")
    for name in (
        b"read", b"write", b"close", b"exit", b"exit_group", b"brk", b"mmap",
        b"munmap", b"mremap", b"mprotect", b"madvise", b"futex", b"getrandom",
        b"rt_sigreturn", b"rt_sigaction", b"rt_sigprocmask", b"clock_gettime",
        b"getpid", b"gettid", b"sched_yield", b"sigaltstack",
    ):
        number = lib.seccomp_syscall_resolve_name(name)
        if number < 0 or lib.seccomp_rule_add(ctx, 0x7fff0000, number, 0):
            raise RuntimeError("Cannot prepare isolation")
    if lib.seccomp_load(ctx):
        raise RuntimeError("Cannot enable isolation")
    lib.seccomp_release(ctx)


def restricted_import(name, globals=None, locals=None, fromlist=(), level=0):
    root = name.split(".")[0]
    if root not in allowed_imports:
        raise ImportError(f"Import '{root}' is blocked in visualizer sandbox")
    return __import__(name, globals, locals, fromlist, level)

safe_builtins = {
    "abs": abs,
    "property": property,
    "all": all,
    "any": any,
    "bool": bool,
    "__build_class__": __build_class__,
    "getattr": getattr,
    "hasattr": hasattr,
    "dict": dict,
    "enumerate": enumerate,
    "float": float,
    "int": int,
    "isinstance": isinstance,
    "issubclass": issubclass,
    "len": len,
    "list": list,
    "map": map,
    "max": max,
    "min": min,
    "object": object,
    "print": print,
    "range": range,
    "reversed": reversed,
    "round": round,
    "set": set,
    "sorted": sorted,
    "str": str,
    "sum": sum,
    "tuple": tuple,
    "type": type,
    "zip": zip,
    "Exception": Exception,
    "ValueError": ValueError,
    "TypeError": TypeError,
    "KeyError": KeyError,
    "IndexError": IndexError,
    "ZeroDivisionError": ZeroDivisionError,
    "__import__": restricted_import,
}

def safe_repr(value, max_len=200):
    try:
        text = repr(value)
    except Exception:
        text = f"<{type(value).__name__}>"
    if len(text) > max_len:
        return text[:max_len] + "..."
    return text

def snapshot_locals(locals_map, limit=50):
    out = {}
    count = 0
    for key, value in locals_map.items():
        if str(key).startswith("__"):
            continue
        out[str(key)] = safe_repr(value)
        count += 1
        if count >= limit:
            break
    return out

# Keep bounded strong references so Python cannot reuse a released object's ID during a trace.
identities = {}


def snapshot_heap(scope):
    roots = {}
    objects = []
    visited = set()
    remaining = 64

    def reference(value):
        nonlocal remaining
        if type(value) in (list, tuple):
            kind, entries = "array", enumerate(value)
        elif type(value) is dict:
            kind, entries = "object", value.items()
        elif type(value).__module__ == "__main__" and not isinstance(value, type):
            try:
                attrs = object.__getattribute__(value, "__dict__")
            except (TypeError, AttributeError):
                return None
            if type(attrs) is not dict:
                return None
            kind, entries = "object", attrs.items()
        else:
            return None
        key = id(value)
        if key not in identities:
            if len(identities) >= 512:
                return None
            identities[key] = (str(len(identities) + 1), value)
        ref = identities[key][0]
        if ref in visited:
            return ref
        if len(objects) >= 16 or not remaining:
            return None
        visited.add(ref)
        node = {"id": ref, "kind": kind, "entries": []}
        objects.append(node)
        for index, (k, item) in enumerate(entries):
            if index >= 20 or not remaining:
                node["partial"] = True
                break
            remaining -= 1
            link = reference(item)
            label = k[:40] if type(k) is str else safe_repr(k, 40)
            node["entries"].append([label, safe_repr(item, 50) if not link else "@" + link, link])
        return ref

    for name, value in list(scope.items())[:50]:
        if not name.startswith("__"):
            ref = reference(value)
            if ref:
                roots[name] = ref
    return {"roots": roots, "objects": objects}


step_descriptions = {
    "execute": "Execute statement",
    "call": "Call function",
    "return": "Return from function",
    "assign": "Assign value",
    "condition": "Evaluate condition",
    "loop": "Iterate loop",
}

trace_bytes = 0
steps = []
call_stack = []
truncated = False
error = None
error_code = None

class TraceLimit(BaseException):
    pass

class OutputBuffer(io.StringIO):
    def write(self, text):
        global truncated
        remaining = 32768 - self.tell()
        if len(text) > remaining:
            super().write(text[:remaining])
            truncated = True
            raise TraceLimit()
        return super().write(text)

stdout_buffer = OutputBuffer()
stderr_buffer = io.StringIO()
output_len = 0

def append_step(frame, action, description, result=None):
    global truncated, output_len, trace_bytes
    if len(steps) >= max_steps:
        truncated = True
        raise TraceLimit()

    line = int(getattr(frame, "f_lineno", 1))
    variables = snapshot_locals(frame.f_locals)
    out = stdout_buffer.getvalue()
    delta = out[output_len:] if len(out) > output_len else ""
    output_len = len(out)

    step = {
        "line": max(line, 1),
        "action": action,
        "description": description,
        "variables": variables,
        "heap": snapshot_heap(frame.f_locals),
        "callStack": list(call_stack),
    }
    if result is not None:
        step["returnValue"] = result
    if delta:
        step["output"] = delta
    trace_bytes += len(json.dumps(step))
    if trace_bytes > 8 << 20:
        truncated = True
        raise TraceLimit()
    steps.append(step)
    return True

def tracer(frame, event, arg):
    if frame.f_code.co_filename != "<user_code>":
        return tracer

    if truncated:
        return None

    if event == "call":
        fn = frame.f_code.co_name
        call_stack.append(fn)
        append_step(frame, "call", f"Call {fn}()")
        return tracer

    if event == "line":
        line = int(getattr(frame, "f_lineno", 1))
        action = line_actions.get(line, "execute")
        # A line containing a call or return precedes the actual frame event.
        if action not in {"execute", "assign", "condition", "loop"}:
            action = "execute"
        append_step(frame, action, step_descriptions.get(action, "Execute statement"))
        return tracer

    if event == "return":
        fn = frame.f_code.co_name
        # CPython also emits "return" when yielding or propagating an exception.
        opcode = dis.opname[frame.f_code.co_code[frame.f_lasti]]
        if opcode.startswith("RETURN_") and fn != "<module>":
            value = safe_repr(arg, 120)
            append_step(frame, "return", f"Return {value} from {fn}()", value)
        else:
            detail = "Program complete" if opcode.startswith("RETURN_") else (
                f"Yield {safe_repr(arg, 120)}" if opcode.startswith("YIELD") else f"Leave {fn} after exception")
            append_step(frame, "execute", detail)
        if call_stack:
            call_stack.pop()
        return tracer

    if event == "exception":
        exc_type, exc_value, _ = arg
        append_step(frame, "execute", f"Exception {exc_type.__name__}: {exc_value}")
        return tracer

    return tracer


if __name__ == "__main__":
    payload = json.loads(sys.stdin.read())
    code = payload["code"]
    max_steps = int(payload.get("max_steps", 1000))
    line_actions = {int(k): str(v) for k, v in payload.get("line_actions", {}).items()}
    timeout_ms = int(payload.get("timeout_ms", 3000))

    try:
        confine()
    except Exception:
        print(json.dumps({"steps": [], "finalOutput": "", "error_code": "sandbox_blocked",
                          "error": "Python needs a Linux trace worker with libseccomp and enforced limits."}))
        sys.exit(0)

    globals_env = {"__builtins__": safe_builtins, "__name__": "__main__"}

    try:
        compiled = compile(code, "<user_code>", "exec")
        sys.settrace(tracer)
        with redirect_stdout(stdout_buffer), redirect_stderr(stderr_buffer):
            exec(compiled, globals_env, globals_env)
    except TraceLimit:
        pass
    except Exception as exc:
        if not error:
            error = f"{type(exc).__name__}: {exc}"
            error_code = "runtime_error"
    finally:
        sys.settrace(None)

    stderr_text = stderr_buffer.getvalue().strip()
    if stderr_text and not error:
        error = stderr_text
        error_code = "runtime_error"

    print(json.dumps({
        "steps": steps,
        "finalOutput": stdout_buffer.getvalue(),
        "error": error,
        "error_code": error_code,
        "truncated": truncated,
    }))
