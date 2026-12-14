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
