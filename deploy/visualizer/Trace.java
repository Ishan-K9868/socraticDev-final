import com.sun.jdi.*;
import com.sun.jdi.connect.ListeningConnector;
import com.sun.jdi.event.*;
import com.sun.jdi.request.EventRequest;
import com.sun.source.tree.*;
import com.sun.source.util.JavacTask;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import javax.lang.model.element.Modifier;
import javax.tools.*;

/** javac and JDI host. The submitted program runs in a separate JVM. */
public class Trace {
    static final Path output = Path.of("output");
    static final Map<Long, String> ids = new HashMap<>();

    static void compile() throws Exception {
        var compiler = ToolProvider.getSystemJavaCompiler();
        var source = Path.of("Snippet.java");
        var file = new SimpleJavaFileObject(source.toUri(), JavaFileObject.Kind.SOURCE) {
            public CharSequence getCharContent(boolean ignore) throws IOException {
                return Files.readString(source);
            }
            public boolean isNameCompatible(String name, JavaFileObject.Kind kind) {
                return kind == JavaFileObject.Kind.SOURCE;
            }
        };
        var diagnostics = new DiagnosticCollector<JavaFileObject>();
        var task = (JavacTask)compiler.getTask(null, null, diagnostics,
            List.of("-g", "-proc:none", "-classpath", ".", "-d", "."), null, List.of(file));
        var unit = task.parse().iterator().next();
        String prefix = unit.getPackageName() == null ? "" : unit.getPackageName() + ".";
        String target = null;
        for (var tree : unit.getTypeDecls()) {
            if (!(tree instanceof ClassTree type)) continue;
            for (var member : type.getMembers()) {
                if (member instanceof MethodTree method && method.getName().contentEquals("main")
                        && method.getModifiers().getFlags().containsAll(Set.of(Modifier.PUBLIC, Modifier.STATIC))
                        && method.getReturnType().toString().equals("void") && method.getParameters().size() == 1
                        && Set.of("String[]", "java.lang.String[]").contains(method.getParameters().get(0).getType().toString())) {
                    target = prefix + type.getSimpleName();
                    break;
                }
            }
            if (target != null) break;
        }
        task.generate();
        boolean failed = false;
        for (var d : diagnostics.getDiagnostics()) {
            if (d.getKind() == Diagnostic.Kind.ERROR) {
                System.err.println(d);
                failed = true;
            }
        }
        if (failed) System.exit(1);
        if (target == null) {
            System.err.println("Add public static void main(String[] args) to a top-level class.");
            System.exit(1);
        }
        Files.writeString(Path.of("target"), target);
    }

    // Serialize only the debugger's bounded maps, lists, strings and primitives.
    static void json(StringBuilder b, Object item) {
        if (item instanceof String s) {
            b.append('"');
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                if (c == '"' || c == '\\') b.append('\\').append(c);
                else if (c < 32) b.append(String.format("\\u%04x", (int)c));
                else b.append(c);
            }
            b.append('"');
        } else if (item instanceof Map<?,?> map) {
            b.append('{');
            for (var e : map.entrySet()) {
                json(b, e.getKey());
                b.append(':');
                json(b, e.getValue());
                b.append(',');
            }
            if (!map.isEmpty()) b.setLength(b.length() - 1);
            b.append('}');
        } else if (item instanceof List<?> list) {
            b.append('[');
            for (var value : list) {
                json(b, value);
                b.append(',');
            }
            if (!list.isEmpty()) b.setLength(b.length() - 1);
            b.append(']');
        } else b.append(item);
    }

    static Value field(ObjectReference obj, String name) {
        var f = obj.referenceType().fieldByName(name);
        return f == null ? null : obj.getValue(f);
    }

    static class Snapshot {
        final Map<String,String> variables = new LinkedHashMap<>(), roots = new HashMap<>();
        final List<Object> objects = new ArrayList<>();
        final Set<String> seen = new HashSet<>();

        void add(List<Object> entries, String key, Value v) {
            String value = show(v);
            entries.add(Arrays.asList(key, value, reference(value)));
        }

        String reference(String value) {
            return value.startsWith("@") ? value.substring(1) : null;
        }

        String show(Value v) {
            if (v == null) return "null";
            if (v instanceof StringReference str) {
                String s = str.value();
                return "\"" + (s.length() > 120 ? s.substring(0, 120) + "…" : s) + "\"";
            }
            if (!(v instanceof ObjectReference obj)) return v.toString();
            String type = obj.referenceType().name();
            if (Set.of("java.lang.Integer", "java.lang.Long", "java.lang.Double", "java.lang.Boolean",
                       "java.lang.Float", "java.lang.Short", "java.lang.Character", "java.lang.Byte").contains(type))
                return show(field(obj, "value"));
            String id = ids.computeIfAbsent(obj.uniqueID(), ignored -> String.valueOf(ids.size() + 1));
            if (seen.contains(id)) return "@" + id;
            if (objects.size() >= 16) return "…";
            seen.add(id);
            var entries = new ArrayList<Object>();
            var record = new HashMap<String,Object>();
            objects.add(record);
            record.put("id", id);
            record.put("entries", entries);
            record.put("kind", "object");
            int size = 0;
            if (obj instanceof ArrayReference || Set.of("java.util.ArrayList", "java.util.Vector", "java.util.Stack",
                    "java.util.PriorityQueue", "java.util.ArrayDeque", "java.util.Arrays$ArrayList",
                    "java.util.ImmutableCollections$ListN").contains(type)) {
                record.put("kind", "array");
                String data = switch (type) {
                    case "java.util.PriorityQueue" -> "queue";
                    case "java.util.ArrayDeque", "java.util.ImmutableCollections$ListN" -> "elements";
                    case "java.util.Arrays$ArrayList" -> "a";
                    default -> "elementData";
                };
                var array = obj instanceof ArrayReference a ? a : (ArrayReference)field(obj, data);
                int start = 0;
                size = array.length();
                if (!(obj instanceof ArrayReference)) {
                    if (field(obj, "size") instanceof IntegerValue n) size = n.value();
                    else if (field(obj, "elementCount") instanceof IntegerValue n) size = n.value();
                    else if (field(obj, "head") instanceof IntegerValue head) {
                        start = head.value();
                        size = Math.floorMod(((IntegerValue)field(obj, "tail")).value() - start, array.length());
                    }
                }
                var values = array.getValues(start, Math.min(Math.min(size, 20), array.length() - start));
                if (values.size() < Math.min(size, 20)) values.addAll(array.getValues(0, Math.min(size, 20) - values.size()));
                for (var value : values) add(entries, String.valueOf(entries.size()), value);
            } else if (type.equals("java.util.ImmutableCollections$List12")) {
                record.put("kind", "array");
                add(entries, "0", field(obj, "e0"));
                var second = field(obj, "e1");
                var factory = obj.virtualMachine().classesByName("java.util.ImmutableCollections").getFirst();
                if (!Objects.equals(second, factory.getValue(factory.fieldByName("EMPTY"))))
                    add(entries, "1", second);
            } else if (type.equals("java.util.TreeMap") || type.equals("java.util.TreeSet")) {
                boolean set = type.endsWith("Set");
                record.put("kind", set ? "array" : "map");
                var map = set ? (ObjectReference)field(obj, "m") : obj;
                size = ((IntegerValue)field(map, "size")).value();
                var node = (ObjectReference)field(map, "root");
                var pending = new ArrayDeque<ObjectReference>();
                while ((node != null || !pending.isEmpty()) && entries.size() < 20) {
                    while (node != null) {
                        pending.push(node);
                        node = (ObjectReference)field(node, "left");
                    }
                    node = pending.pop();
                    if (set) add(entries, String.valueOf(entries.size()), field(node, "key"));
                    else add(entries, show(field(node, "key")), field(node, "value"));
                    node = (ObjectReference)field(node, "right");
                }
            } else if (type.equals("java.util.LinkedList")) {
                record.put("kind", "array");
                size = ((IntegerValue)field(obj, "size")).value();
                var node = (ObjectReference)field(obj, "first");
                while (node != null && entries.size() < 20) {
                    add(entries, String.valueOf(entries.size()), field(node, "item"));
                    node = (ObjectReference)field(node, "next");
                }
            } else if (Set.of("java.util.HashMap","java.util.LinkedHashMap","java.util.HashSet","java.util.LinkedHashSet").contains(type)) {
                boolean set = type.endsWith("Set");
                record.put("kind", set ? "array" : "map");
                var map = set ? (ObjectReference)field(obj, "map") : obj;
                size = ((IntegerValue)field(map, "size")).value();
                if (field(map, "table") instanceof ArrayReference table) {
                    for (var slot : table.getValues(0, Math.min(256, table.length()))) {
                        var node = (ObjectReference)slot;
                        while (node != null && entries.size() < 20) {
                            if (set) add(entries, String.valueOf(entries.size()), field(node, "key"));
                            else add(entries, show(field(node, "key")), field(node, "value"));
                            node = (ObjectReference)field(node, "next");
                        }
                    }
                }
            } else if (!type.startsWith("java.") && !type.startsWith("jdk.")) {
                var fields = obj.referenceType().allFields().stream()
                    .filter(f -> !f.isStatic() && !f.isSynthetic()).toList();
                size = fields.size();
                var values = obj.getValues(fields.subList(0, Math.min(20, size)));
                for (var f : fields.subList(0, Math.min(20, size))) add(entries, f.name(), values.get(f));
            } else entries.add(Arrays.asList("type", type, null));
            if (size > entries.size()) record.put("partial", true);
            return "@" + id;
        }

        void local(String name, Value value) {
            String label;
            try { label = show(value); }
            catch (RuntimeException ex) { label = "<unavailable>"; }
            variables.put(name, label);
            if (reference(label) != null) roots.put(name, reference(label));
        }
    }

    static boolean submitted(Location location) {
        try { return location.sourceName().equals("Snippet.java"); }
        catch (AbsentInformationException e) { return false; }
    }

    static String capture(LocatableEvent event) throws Exception {
        var thread = event.thread();
        var frames = thread.frames(0, Math.min(thread.frameCount(), 80));
        var current = frames.get(0);
        var stack = new ArrayList<String>();
        for (var frame : frames) {
            var location = frame.location();
            if (submitted(location)) stack.add(location.method().name());
        }
        Collections.reverse(stack);
        var snap = new Snapshot();
        if (current.thisObject() != null) snap.local("this", current.thisObject());
        try {
            var locals = current.visibleVariables().stream().limit(40).toList();
            var values = current.getValues(locals);
            for (var local : locals) {
                if (local.isArgument() && current.location().method().name().equals("main")
                        && values.get(local) instanceof ArrayReference array && array.length() == 0) continue;
                snap.local(local.name(), values.get(local));
            }
        } catch (AbsentInformationException ignored) { /* Synthetic methods may lack a locals table. */ }
        var b = new StringBuilder();
        var data = new LinkedHashMap<String,Object>();
        data.put("line", event.location().lineNumber());
        data.put("callStack", stack);
        data.put("written", Files.size(output));
        data.put("variables", snap.variables);
        if (event instanceof MethodExitEvent exit) {
            try { data.put("returnValue", snap.show(exit.returnValue())); }
            catch (RuntimeException ignored) { data.put("returnValue", "<unavailable>"); }
        }
        data.put("heap", Map.of("roots", snap.roots, "objects", snap.objects));
        json(b, data);
        return b.toString();
    }

    static void trace(String target, int limit) throws Exception {
        var listener = Bootstrap.virtualMachineManager().listeningConnectors().stream()
            .filter(c -> c.name().equals("com.sun.jdi.SocketListen")).findFirst().orElseThrow();
        var args = listener.defaultArguments();
        args.get("localAddress").setValue("127.0.0.1");
        args.get("timeout").setValue("3000");
        var address = listener.startListening(args);
        var child = new ProcessBuilder("java", "-XX:ActiveProcessorCount=2", "-Xmx192m",
            "-agentlib:jdwp=transport=dt_socket,server=n,suspend=y,address=" + address,
            "-cp", ".", target).redirectInput(new File("input")).redirectOutput(output.toFile())
            .redirectError(new File("error")).start();
        try (var writer = Files.newBufferedWriter(Path.of("events"))) {
            var vm = listener.accept(args);
            listener.stopListening(args);
            var requests = vm.eventRequestManager();
            var prepare = requests.createClassPrepareRequest();
            prepare.addSourceNameFilter("Snippet.java");
            prepare.enable();
            int count = 0;
            while (true) {
                var events = vm.eventQueue().remove();
                for (var event : events) {
                    if (event instanceof ClassPrepareEvent prepared) {
                        if (vm.canGetMethodReturnValues()) {
                            var exits = requests.createMethodExitRequest();
                            exits.addClassFilter(prepared.referenceType().name());
                            exits.enable();
                        }
                        for (var location : prepared.referenceType().allLineLocations()) {
                            var bp = requests.createBreakpointRequest(location);
                            bp.setSuspendPolicy(EventRequest.SUSPEND_ALL);
                            bp.enable();
                        }
                    } else if (event instanceof BreakpointEvent || (event instanceof MethodExitEvent exit
                            && exit.location().lineNumber() > 0 && !exit.method().returnTypeName().equals("void"))) {
                        if (count++ >= limit || Files.size(Path.of("events")) >= (7 << 20) || Files.size(output) > 32768) {
                            Files.createFile(Path.of("partial"));
                            return;
                        }
                        writer.write(capture((LocatableEvent)event));
                        writer.newLine();
                        writer.flush();
                    } else if (event instanceof VMDisconnectEvent) {
                        System.exit(child.waitFor());
                    }
                }
                events.resume();
            }
        } catch (VMDisconnectedException done) {
            System.exit(child.waitFor());
        } finally {
            if (child.isAlive()) child.destroyForcibly();
        }
    }

    public static void main(String[] args) throws Exception {
        if (args[0].equals("compile")) compile();
        else trace(args[1], Integer.parseInt(args[2]));
    }
}
