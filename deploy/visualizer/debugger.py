"""Loaded by GDB's embedded Python. Observe user locations without stepping into STL code."""
import itertools
import json
from pathlib import Path
import gdb

ids = {}
events = open("events", "w", buffering=1)
output = Path("output")
limit = int(gdb.parse_and_eval("$limit"))
count = 0
exit_code = None


class Snapshot:
    def __init__(self):
        self.objects = {}
        self.roots = {}
        self.variables = {}

    def value(self, v):
        try:
            return self.inspect(v)
        except (gdb.error, RuntimeError, OverflowError, ValueError, IndexError, TypeError):
            return "<unavailable>", None

    def inspect(self, v):
        t = v.type.strip_typedefs()
        if t.code in (gdb.TYPE_CODE_REF, gdb.TYPE_CODE_RVALUE_REF):
            return self.value(v.referenced_value())
        if t.code == gdb.TYPE_CODE_PTR:
            if not int(v):
                return "nullptr", None
            target = t.target().strip_typedefs()
            if target.code in (gdb.TYPE_CODE_STRUCT, gdb.TYPE_CODE_ARRAY):
                return self.value(v.dereference())
            return str(v)[:120], None
        if t.code not in (gdb.TYPE_CODE_STRUCT, gdb.TYPE_CODE_ARRAY):
            return str(v)[:120], None
        # Container adaptors expose their underlying sequence as c.
        if str(t.unqualified()).startswith(("std::queue<", "std::priority_queue<", "std::stack<")):
            return self.value(v["c"])
        printer = gdb.default_visualizer(v)
        if printer and not hasattr(printer, "children"):
            return str(v)[:120], None
        if v.address is None or len(self.objects) >= 16:
            return str(t)[:64], None
        key = (int(v.address), str(t.unqualified()))
        ref = ids.setdefault(key, str(len(ids) + 1))
        if ref in self.objects:
            return "@" + ref, ref
        obj = {"id": ref, "kind": "object", "entries": []}
        self.objects[ref] = obj
        if t.code == gdb.TYPE_CODE_ARRAY:
            obj["kind"] = "array"
            children = ((str(i), v[i]) for i in range(t.range()[1] + 1))
        elif printer:
            hint = printer.display_hint() if hasattr(printer, "display_hint") else None
            if hint == "map":
                obj["kind"] = "map"
                pairs = iter(printer.children())
                children = ((str(k)[:40], val) for (_, k), (_, val) in zip(pairs, pairs))
            else:
                obj["kind"] = "array"
                children = ((str(i), item) for i, (_, item) in enumerate(printer.children()))
        else:
            children = ((f.name, v[f]) for f in t.fields() if f.name and not f.is_base_class)
        for name, child in itertools.islice(children, 21):
            if len(obj["entries"]) == 20:
                obj["partial"] = True
                break
            obj["entries"].append([name, *self.value(child)])
        return "@" + ref, ref

    def capture(self, frame, line):
        block = frame.block()
        while block and not block.is_static and not block.is_global:
            for symbol in block:
                if not (symbol.is_argument or symbol.is_variable) or not symbol.name:
                    continue
                if symbol.name in self.variables or symbol.name.startswith("__"):
                    continue
                # GCC can expose uninitialized locals at earlier lines of the block.
                if not symbol.is_argument and symbol.line >= line:
                    continue
                try:
                    value, ref = self.value(frame.read_var(symbol))
                except gdb.error:
                    continue
                self.variables[symbol.name] = value
                if ref:
                    self.roots[symbol.name] = ref
                if len(self.variables) >= 40:
                    return
            block = block.superblock


# One finish probe per live user frame. A recursive call has its own probe
# even if every invocation returns to the same address.
pending = {}
lines = Path("main.cpp").read_text().splitlines()


def emit(step):
    global count
    if count >= limit or events.tell() >= 7 << 20 or output.stat().st_size > 32768:
        Path("partial").touch()
        return False
    events.write(json.dumps(dict(step, written=output.stat().st_size)) + "\n")
    count += 1
    return True


class Result(gdb.FinishBreakpoint):
    def __init__(self, frame, depth):
        super().__init__(frame, internal=True)
        self.silent = True
        self.depth = depth
        self.step = None

    def out_of_scope(self):
        pending.pop(self.depth, None)

    def stop(self):
        pending.pop(self.depth, None)
        try:
            value = self.return_value
            if value is not None and value.type.code != gdb.TYPE_CODE_VOID and self.step:
                emit(dict(self.step, returnValue=str(value)[:120]))
        except (gdb.error, RuntimeError, ValueError):
            pass  # Some ABIs don't expose a return register for this type.
        return False


def record():
    frame = gdb.newest_frame()
    line = frame.find_sal().line
    snap = Snapshot()
    snap.capture(frame, line)
    stack = []
    while frame and len(stack) < 80:
        sal = frame.find_sal()
        if sal.symtab and sal.symtab.filename == "main.cpp":
            stack.append((frame.name() or "?").split("(")[0].split("::")[-1][:80])
        frame = frame.older()
    step = dict(line=line, callStack=stack[::-1], variables=snap.variables,
                heap=dict(roots=snap.roots, objects=list(snap.objects.values())))
    depth = len(stack)
    closing = 0 < line <= len(lines) and lines[line - 1].strip() == "}"
    if 1 < depth < 80:
        if depth not in pending:
            try:
                pending[depth] = Result(gdb.newest_frame(), depth)
            except (gdb.error, RuntimeError, ValueError):
                pass
        probe = pending.get(depth)
        if probe is not None:
            if closing and probe.step and "return" in lines[probe.step["line"] - 1]:
                return True
            probe.step = step
    return emit(step)


def exited(event):
    global exit_code
    exit_code = getattr(event, "exit_code", 1)


gdb.events.exited.connect(exited)
gdb.execute("set confirm off")
gdb.execute("set disable-randomization off")
gdb.execute("set print elements 24")
gdb.execute("set print frame-arguments none")
gdb.execute("set pagination off")
unit = gdb.lookup_global_symbol("main").symtab
for number in sorted({item.line for item in unit.linetable() if item.line > 0}):
    bp = gdb.Breakpoint(f"main.cpp:{number}", internal=True)
    bp.silent = True
gdb.execute("run < input > output 2> error", to_string=True)
while exit_code is None:
    sal = gdb.newest_frame().find_sal()
    signal_info = gdb.execute("info program", to_string=True)
    if "signal " in signal_info:
        with open("error", "a") as msg:
            msg.write("\n" + signal_info.split("signal ", 1)[1].splitlines()[0])
        exit_code = 1
        break
    if sal.symtab and sal.symtab.filename == "main.cpp" and not record():
        break
    gdb.execute("continue", to_string=True)
gdb.execute(f"quit {exit_code or 0}")
