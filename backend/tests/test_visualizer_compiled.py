"""Real compiler checks. Set VISUALIZER_COMPILER_SOCKET to a running worker."""
from pathlib import Path

import pytest

from src.config.settings import settings
from src.services.visualizer_ai_service import VisualizerAIService

compiler = pytest.mark.skipif(not Path(settings.visualizer_compiler_socket).is_socket(),
                              reason="requires the compiler container socket")


async def test_missing_worker_explains_setup(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "visualizer_compiler_socket", str(tmp_path / "missing"))
    result = await VisualizerAIService().analyze("execution", "class A {}", "java")
    assert not result["steps"] and "compiler service" in result["error"]


PROGRAMS = {
    "java": """package demo;
import java.util.*;
public class Demo {
    record Node(int val, Node next) {}
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        Node tail = new Node(sc.nextInt(), null);
        Node head = new Node(4, tail);
        ArrayList<Integer> items = new ArrayList<>();
        items.add(head.val());
        items.add(tail.val());
        System.out.println(items.stream().mapToInt(i -> i * i).sum());
    }
}""",
    "cpp": """#include <iostream>
#include <vector>
#include <numeric>
struct Node { int val; Node *next; };
int main() {
    Node tail{0, nullptr};
    std::cin >> tail.val;
    Node head{4, &tail};
    auto &alias = head;
    std::vector<int> items{alias.val, head.next->val};
    std::cout << std::inner_product(items.begin(), items.end(), items.begin(), 0) << std::endl;
}""",
}


@compiler
@pytest.mark.parametrize("lang", PROGRAMS)
async def test_real_compiler_stdin_heap_and_output(lang):
    service = VisualizerAIService()
    for playback in (False, True):
        result = await service.analyze("execution", PROGRAMS[lang], lang, stdin="7\n",
                                       record_trace=playback, timeout_ms=8000)
        assert not result.get("error"), result.get("error")
        assert result["finalOutput"] == "65\n"
        assert bool(result["steps"]) == playback
    heap = next(step["heap"] for step in reversed(result["steps"]) if "items" in step["heap"]["roots"])
    objects = {obj["id"]: obj["entries"] for obj in heap["objects"]}
    roots = heap["roots"]
    assert [item[1] for item in objects[roots["items"]]] == ["4", "7"]
    assert any(key == "next" and ref == roots["tail"] for key, _, ref in objects[roots["head"]])
    if lang == "cpp":
        assert roots["head"] == roots["alias"]
    assert "".join(step.get("output", "") for step in result["steps"]) == result["finalOutput"]


@compiler
@pytest.mark.parametrize("lang", PROGRAMS)
async def test_native_diagnostics_and_step_budget(lang):
    service = VisualizerAIService()
    error = await service.analyze("execution", PROGRAMS[lang].replace("4,", "missing,"), lang)
    assert error["error_code"] == "compile_error" and "missing" in error["error"]
    result = await service.analyze("execution", PROGRAMS[lang], lang, stdin="2", max_steps=2)
    assert len(result["steps"]) == 2 and result["meta"]["truncated"]


@compiler
async def test_java_collections():
    program = """import java.util.*;
public class Main {
    public static void main(String[] args) {
        var map = new TreeMap<Integer, Integer>();
        map.put(8, 12);
        map.put(3, 6);
        var values = List.of(3, 8);
        System.out.println(map.get(values.get(0)));
    }
}"""
    result = await VisualizerAIService().analyze("execution", program, "java")
    assert result["finalOutput"] == "6\n"
    heap = result["steps"][-1]["heap"]
    objects = {obj["id"]: obj for obj in heap["objects"]}
    tree = objects[heap["roots"]["map"]]
    assert tree["kind"] == "map" and tree["entries"] == [["3", "6", None], ["8", "12", None]]
    assert len(objects[heap["roots"]["values"]]["entries"]) == 2


@compiler
async def test_cpp_priority_queue():
    program = """#include <queue>
#include <iostream>
int main() {
    std::priority_queue<int> pq;
    pq.push(1);
    pq.push(9);
    std::cout << pq.top();
}"""
    result = await VisualizerAIService().analyze("execution", program, "cpp")
    assert result["finalOutput"] == "9"
    heap = result["steps"][-1]["heap"]
    assert heap["objects"][0]["entries"][0][1] == "9"


@compiler
@pytest.mark.parametrize("lang", PROGRAMS)
async def test_actual_recursive_returns_before_output(lang):
    body = """int accumulate(int x) {
    if (x < 2) return x;
    return x + accumulate(x - 2);
}"""
    code = ("#include <iostream>\n" + body + "\nint main() {\n std::cout << accumulate(7);\n}"
            if lang == "cpp" else "class Main {\nstatic " + body
            + "\npublic static void main(String[] args) {\n System.out.print(accumulate(7));\n}\n}")
    result = await VisualizerAIService().analyze("execution", code, lang, timeout_ms=8000)
    assert not result.get("error"), result.get("error")
    returns = [s for s in result["steps"] if s["action"] == "return"]
    assert [(s["variables"]["x"], s["returnValue"]) for s in returns] == [
        ("1", "1"), ("3", "4"), ("5", "9"), ("7", "16")]
    assert all(not s.get("output") for s in returns)
    assert result["finalOutput"] == "16"
