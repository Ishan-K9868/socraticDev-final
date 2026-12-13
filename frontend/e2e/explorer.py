"""Run against disposable local services. Creates one upload and one Arena attempt."""
import os
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

url = os.getenv("EXPLORER_URL", "http://localhost:5173")

with TemporaryDirectory() as folder, sync_playwright() as pw:
    project = Path(folder)
    (project / "lib").mkdir()
    (project / "lib" / "policy.py").write_text("def validate(): return True")
    (project / "lib" / "__init__.py").write_text("")
    (project / "service.py").write_text(
        "from lib.policy import validate\ndef check(): return validate()"
    )
    (project / "main.py").write_text(
        "from service import check\ndef run(): return check()"
    )
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    p = browser.new_page(viewport={"width": 1440, "height": 900})
    p.set_default_timeout(30000)
    p.add_init_script("localStorage.setItem('socraticdev-onboarding','true')")
    p.goto(url + "/app", wait_until="domcontentloaded")
    p.locator('[title="Project"]').first.click()
    p.locator("#file-upload").set_input_files(folder)
    p.get_by_text("Reset Project", exact=True).wait_for(timeout=90000)
    p.locator('[title="Graph"]').first.click()
    graph = p.locator(".cx:visible")

    def click(text):
        graph.get_by_text(text, exact=True).first.click()

    def find(text):
        graph.get_by_label("Search graph").fill(text)
        graph.locator(".cx-results button").filter(has_text=text).first.click()

    graph.locator(".cx-map").wait_for()
    find("main.py")
    click("Trace path →")
    find("policy.py")
    expect(graph.locator("footer")).to_contain_text("2 hops")
    click("Calls")
    expect(graph.locator("svg g[role=button]")).to_have_count(3)
    find("validate")
    expect(graph.locator("summary")).to_contain_text("Potential impact · 2")
    p.set_viewport_size({"width": 390, "height": 844})
    graph.locator(".cx-map").wait_for()
    assert graph.locator("svg").bounding_box()["width"] <= 390
    p.set_viewport_size({"width": 1440, "height": 900})
    click("Open file ↗")
    expect(p.locator(".monaco-editor .view-lines").first).to_contain_text("validate")
    p.goto(url + "/arena", wait_until="domcontentloaded")
    p.get_by_text("Two receipts for one payment", exact=True).first.click()
    p.get_by_text("Start challenge", exact=False).click()
    p.get_by_text("Graph", exact=True).click()
    click("Calls")
    expect(graph.locator("svg g[role=button]")).to_have_count(2)
    find("receipt_key")
    click("Open file ↗")
    expect(p.locator(".monaco-editor .view-lines").first).to_contain_text("receipt_key")
    expect(p.locator("dialog[open]")).to_have_count(0)
    print("Explorer, source navigation, impact, paths and Arena passed")
