"""Runs against real Ollama, Neo4j, Postgres and the web UI. No API keys."""
import os
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

url = os.getenv("EXPLORER_URL", "http://localhost:5173")
with TemporaryDirectory() as folder, sync_playwright() as pw:
    project = Path(folder)
    (project / "receipts.py").write_text(
        "def receipt_for_payment(payment_id):\n"
        "    # Deduplicate payment receipts for a customer invoice\n"
        "    return 'invoice:' + payment_id\n"
    )
    (project / "invoices.py").write_text(
        "def receipt_for_invoice(payment_id):\n"
        "    # Deduplicate payment receipts for a customer invoice\n"
        "    return 'receipt:' + payment_id\n"
    )
    (project / "weather.py").write_text(
        "def celsius(degrees): return (degrees - 32) * 5/9"
    )
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    p = browser.new_page(viewport={"width": 1440, "height": 900})
    p.set_default_timeout(45000)
    p.add_init_script("localStorage.setItem('socraticdev-onboarding','true')")
    p.goto(url + "/app", wait_until="domcontentloaded")
    p.locator('[title="Project"]').first.click()
    p.locator("#file-upload").set_input_files(folder)
    p.get_by_text("Reset Project", exact=True).wait_for(timeout=90000)
    p.locator('[title="Graph"]').first.click()
    graph = p.locator(".cx:visible")

    def button(name):
        return graph.get_by_role("button", name=name, exact=True).first

    button("Search code").click()
    expect(graph.locator(".cx-index")).to_contain_text(
        "chunks indexed locally", timeout=150000
    )
    graph.get_by_label("Search project code").fill("avoid duplicate customer bills")
    button("Run code search").click()
    expect(graph.locator(".cx-discover")).to_contain_text(
        "Keyword + semantic", timeout=20000
    )
    first = graph.locator(".cx-discover article").first
    assert "weather.py" not in first.inner_text()
    print("Hybrid match", first.inner_text(), flush=True)
    p.set_viewport_size({"width": 390, "height": 844})
    assert graph.locator(".cx-discover").bounding_box()["width"] <= 390
    first.locator(".cx-entry").click()
    p.set_viewport_size({"width": 1440, "height": 900})
    graph.get_by_role("button", name="Find similar files").click()
    graph.locator(".cx-near").wait_for()
    expect(graph.locator(".cx-near")).to_contain_text("cosine", ignore_case=True)
    graph.locator('svg path[stroke-dasharray="3 6"]:not([marker-end])').first.wait_for(
        state="attached"
    )
    expect(graph.locator("aside summary")).to_contain_text("Potential impact · 0")
    expect(graph.locator("aside")).to_contain_text("Outgoing · 0")
    button("Hide similarity").click()
    expect(graph.locator('svg path[stroke-dasharray="3 6"]')).to_have_count(0)
    button("Open file ↗").click()
    expect(p.locator(".monaco-editor .view-lines").first).to_contain_text("payment_id")
    p.goto(url + "/arena", wait_until="domcontentloaded")
    p.get_by_text("Two receipts for one payment", exact=True).first.click()
    p.get_by_text("Start challenge", exact=False).click()
    p.get_by_text("Graph", exact=True).click()
    button("Search code").click()
    graph.get_by_label("Search project code").fill("receipt_key")
    button("Run code search").click()
    graph.locator(".cx-discover article").first.wait_for()
    button("Open file").click()
    expect(p.locator(".monaco-editor .view-lines").first).to_contain_text("receipt_key")
    print("Local search, related links, impact isolation, navigation and Arena passed")
