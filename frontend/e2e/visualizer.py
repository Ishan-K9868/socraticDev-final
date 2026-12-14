"""Exercise the visualizer against Vite and the configured Python analyzer.

VISUALIZER_URL=http://127.0.0.1:5173/visualizer python e2e/visualizer.py
Requires Playwright for Python, Chromium and a local Python backend.
"""
import os
import re
import shutil
from playwright.sync_api import sync_playwright, expect

URL = os.environ.get("VISUALIZER_URL", "http://127.0.0.1:5173/visualizer")


def exercise(page):
    errors, requests = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda req: requests.append(req.url) if "/visualization/analyze" in req.url else None)
    page.set_default_timeout(15000)
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    loc = page.locator
    language = page.get_by_label("Language", exact=True)
    example = page.get_by_label("Load example", exact=True)
    slider = page.get_by_label("Execution step", exact=True)
    console = loc(".vz-output")

    def click(name):
        page.get_by_role("button", name=name, exact=True).first.click()

    def edit(code):
        loc(".view-lines").click(position={"x": 8, "y": 12})
        page.keyboard.press("Control+a")
        # Pasting preserves indentation. insert_text triggers auto-indent after every newline.
        page.evaluate("text => navigator.clipboard.writeText(text)", code)
        page.keyboard.press("Control+v")
        expect(slider).to_have_count(0)

    def run():
        click("Run trace")
        expect(slider).to_be_visible(timeout=25000)

    expect(loc(".vz-symbol")).to_have_count(5, timeout=30000)
    expect(loc(".view-lines")).to_be_visible()
    loc(".vz-symbol").filter(has_text="checkout").click()
    expect(loc(".vz-highlight")).to_have_count(1)
    expect(loc(".vz-links")).to_contain_text("subtotal")
    page.get_by_label("External").uncheck()
    expect(loc(".vz-symbol")).to_have_count(4)
    click("Expand visualization")
    expect(loc(".vz-source")).to_be_hidden()
    click("Show editor")
    for lang in ("java", "cpp", "c", "csharp", "go", "rust", "ruby", "typescript", "javascript", "python"):
        language.select_option(lang)
        expect(loc(".vz-symbol").filter(has_text="discount" if lang != "csharp" else "Discount")).to_have_count(1)
        expect(loc(".react-flow__edge").first).to_be_attached()
        expect(loc(".vz-editor .view-line").first).to_be_visible()
    edit("def outer():\n    def nested():\n        return 1\n    return nested()\nouter()")
    click("Map code")
    expect(loc(".vz-symbol")).to_have_count(3)
    loc(".vz-symbol").filter(has_text="outer").click()
    expect(loc(".vz-links")).to_contain_text("nested")
    edit("def broken(:")
    click("Map code")
    expect(loc(".vz [role=alert]")).to_contain_text("line 1")
    page.once("dialog", lambda dialog: dialog.accept())
    example.select_option("checkout")
    expect(loc(".vz-symbol")).to_have_count(5)
    assert not requests
    click("Execution trace")
    for lang in ("python", "javascript", "typescript"):
        language.select_option(lang)
        run()
        expect(console).to_contain_text("No output yet")
        click("Play")
        expect(slider).not_to_have_value("0")
        click("Pause")
        click("Last step")
        expect(console).to_have_text("45")
        click("First step")
        expect(console).to_contain_text("No output yet")
        if lang == "typescript":
            slider.fill("9")
            loc(".view-line").filter(has_text=re.compile(r"total.\+=.price")).click()
            expect(slider).to_have_value("5")
            slider.fill("9")
            click("Watch total")
            expect(loc(".vz-history")).to_contain_text("43")
            expect(loc(".vz-history")).to_contain_text("55")
            click("Step out")
            expect(loc(".vz-stack")).not_to_contain_text("subtotal")
        example.select_option("recursion")
        run()
        slider.fill("6")
        expect(loc(".vz-stack")).to_contain_text("factorial")
        click("Last step")
        expect(console).to_have_text("120")
    assert len(requests) == 2, requests

    edit("let n: number = 0; while (true) n++;")
    run()
    expect(loc(".vz-warning")).to_contain_text("partial")
    edit("console.log(typeof fetch, typeof process, typeof document)")
    run()
    click("Last step")
    expect(console).to_have_text("undefined undefined undefined")
    edit("const result = ;")
    click("Run trace")
    expect(loc(".vz [role=alert]")).to_be_visible()
    edit("console.log('saved draft')")
    language.select_option("go")
    click("Execution trace")
    expect(loc(".vz-empty")).to_contain_text("Go supports call graphs")
    language.select_option("typescript")
    run()
    click("Last step")
    expect(console).to_have_text("saved draft")
    edit("console.log(1); throw new Error('stopped')")
    run()
    expect(loc(".vz-warning")).to_contain_text("stopped")
    click("Last step")
    expect(console).to_have_text("1")
    assert len(requests) == 2

    page.set_viewport_size({"width": 390, "height": 840})
    language.select_option("java")
    expect(loc(".vz-symbol").first).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=shutil.which("chromium"), args=["--no-sandbox"])
        context = browser.new_context(viewport={"width": 1360, "height": 850}, permissions=["clipboard-read", "clipboard-write"])
        exercise(context.new_page())
        browser.close()
        print("Passed all ten graph examples and three execution runtimes.")
