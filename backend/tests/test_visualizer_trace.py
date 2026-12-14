from src.services.visualizer_ai_service import VisualizerAIService


def trace(code, limit=100):
    return VisualizerAIService()._analyze_execution_trace(code, limit, 2000)


def test_handled_exception_and_output_deltas():
    result = trace("try:\n    1/0\nexcept ZeroDivisionError:\n    print('ok')\nprint()\nprint('  ', end='')")
    assert result["error"] is None
    assert "".join(step.get("output", "") for step in result["steps"]) == result["finalOutput"] == "ok\n\n  "


def test_unhandled_exception_keeps_steps():
    result = trace("x = 0\nprint(2/x)")
    assert result["steps"]
    assert result["error_code"] == "runtime_error"


def test_step_budget_preserves_partial_trace():
    result = trace("while True:\n    print(1)", 10)
    assert len(result["steps"]) == 10
    assert result["truncated"] and not result["error"]
    exact = trace("x = 1")
    assert not trace("x = 1", len(exact["steps"]))["truncated"]


def test_large_output_is_bounded():
    result = trace("print('x' * 100000)")
    assert result["truncated"]
    assert len(result["finalOutput"]) == 32768


async def test_public_service_uses_the_requested_limits():
    result = await VisualizerAIService().analyze("execution", "while True:\n    pass", "python", max_steps=15)
    assert len(result["steps"]) == 15
    assert result["meta"]["truncated"]


def test_reference_identity_cycles_and_immutable_history():
    result = trace("a = [1]\nb = a\na[0] = 7\na.append(a)")
    before, after = result["steps"][-3]["heap"], result["steps"][-1]["heap"]
    assert before["roots"]["a"] == after["roots"]["b"]
    assert before["objects"][0]["entries"][0][1] == "1"
    assert after["objects"][0]["entries"] == [["0", "7", None], ["1", "@1", "1"]]


def test_guest_kernel_policy():
    # Use a trusted diagnostic in place of user code, after the actual guest lockdown.
    import subprocess
    import sys
    from src.services.visualizer_ai_service import _TRACE_RUNNER_SCRIPT

    script = _TRACE_RUNNER_SCRIPT.split("    globals_env =")[0] + """
try:
    open('/etc/hostname')
except PermissionError:
    print('denied')
"""
    run = subprocess.run([sys.executable, "-I", "-S", "-c", script], input='{"code":""}',
                         text=True, capture_output=True, timeout=4)
    assert run.stdout.strip() == "denied"

def test_isolation_failure_blocks_user_code(monkeypatch):
    from src.services import visualizer_ai_service as service

    monkeypatch.setattr(service, "_TRACE_RUNNER_SCRIPT",
                        service._TRACE_RUNNER_SCRIPT.replace('libseccomp.so.2', 'missing-filter.so'))
    result = trace("print(42)")
    assert result["error_code"] == "sandbox_blocked"
    assert not result["steps"] and not result["finalOutput"]


def test_return_values_only_on_completed_returns():
    result = trace("def square(x):\n    return x*x\nprint(square(square(3)))")
    assert [s["returnValue"] for s in result["steps"] if "returnValue" in s] == ["9", "81"]
    assert result["finalOutput"] == "81\n"
    failed = trace("def bad():\n    return 1/0\nbad()")
    assert all("returnValue" not in s for s in failed["steps"])
