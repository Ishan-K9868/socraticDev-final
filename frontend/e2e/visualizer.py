"""Exercise the visualizer against Vite and the configured execution services.

VISUALIZER_URL=http://127.0.0.1:5173/visualizer python e2e/visualizer.py
Requires Playwright for Python, Chromium and the API with the compiler service connected.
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
        if "\n" in code:
            page.evaluate("text => navigator.clipboard.writeText(text)", code)
            page.keyboard.press("Control+v")
        else:
            page.keyboard.insert_text(code)
        expect(loc(".view-lines")).to_contain_text(code.splitlines()[0][:20])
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
    for lang in ("java", "cpp", "python", "javascript", "typescript"):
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
        if lang in ("cpp", "java"):
            click("Live graph")
            expect(loc(".vz-focused")).to_contain_text("main")
            slider.fill("7")
            expect(loc(".vz-focused")).to_contain_text("factorial")
            expect(loc(".vz-focused")).to_contain_text("4×")
            click("First step")
            expect(loc(".vz-symbol[title=factorial]")).to_contain_text("0×")
            click("State")
    assert len(requests) == 6, requests

    # Non-preset code. Evaluate an increment once, pass its value through an
    # expression-bodied arrow, and rewind without revealing later results.
    edit("""let ticks = 0;
const twice = (v: number) => v + v;
function solve(x: number) {
    if (x > 1) return twice(++ticks) + x;
    return x;
}
console.log(solve(4), ticks);""")
    run()
    slider.fill("4")
    expect(loc(".vz-formula")).to_contain_text("true")
    slider.fill("8")
    expect(loc(".vz-formula")).to_contain_text("1 + 1")
    expect(loc(".vz-story")).to_contain_text("twice(v=1) returns 2")
    slider.fill("9")
    expect(loc(".vz-formula")).to_contain_text("2 + 4")
    click("Last step")
    expect(console).to_have_text("6 1")
    click("First step")
    expect(console).to_contain_text("No output yet")
    expect(loc(".vz-story")).not_to_contain_text("returns 2")

    edit("""function choose() {
    try { return 7; }
    finally { return 11; }
}
console.log(choose());""")
    run()
    click("Last step")
    expect(console).to_have_text("11")
    click("Previous step")
    expect(loc(".vz-story")).to_contain_text("returns 11")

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
    assert len(requests) == 6

    page.on("dialog", lambda dialog: dialog.accept())
    for lang in ("java", "cpp", "python", "javascript", "typescript"):
        language.select_option(lang)
        example.select_option("sort")
        run()
        click("Last step")
        expect(console).to_have_text("1 2 5 7" if lang in ("cpp", "java") else "[1, 2, 5, 7]")
        click("Memory")
        expect(loc(".vz-object").filter(has_text="items").locator(".vz-cells code")).to_have_text(["1", "2", "5", "7"])
        if lang in ("java", "cpp"):
            click("Predict")
            expect(loc(".vz-predict")).to_contain_text("After line")
        if lang == "javascript":
            slider.fill("7")
            expect(loc(".vz-memory")).to_contain_text("Shared reference")
            expect(loc(".vz-cells code")).to_have_text(["2", "7", "5", "1"])
            slider.fill("5")
            expect(loc(".vz-cells code")).to_have_text(["7", "2", "5", "1"])
        click("State")
    assert len(requests) == 9
    for lang, sample, size in (("python", "tree", 5), ("typescript", "list", 3)):
        language.select_option(lang)
        example.select_option(sample)
        run()
        click("Last step")
        click("Memory")
        expect(loc(".vz-net rect")).to_have_count(size)
        expect(loc(".vz-net polyline")).to_have_count(size - 1)
        click("First step")
        if lang == "python":
            expect(loc(".vz-net")).to_have_count(0)
            click("Show data")
        # Python records before the first assignment, TypeScript immediately after it.
        expect(loc(".vz-net rect")).to_have_count(1)
        expect(loc(".vz-net polyline")).to_have_count(0)
    for lang in ("java", "cpp"):
        language.select_option(lang)
        for sample, size, expected in (("list", 3, "3 5 8"), ("tree", 5, "5")):
            example.select_option(sample)
            run()
            click("Last step")
            expect(console).to_have_text(expected)
            click("Memory")
            expect(loc(".vz-net rect")).to_have_count(size)
            expect(loc(".vz-net polyline")).to_have_count(size - 1)
        example.select_option("frequency")
        stdin = page.get_by_role("textbox", name="Standard input")
        stdin.fill("4\n42 8 42 42\n")
        run()
        click("Last step")
        expected = "{8=1, 42=3}" if lang == "java" else "8 -> 1 42 -> 3"
        expect(console).to_have_text(expected)
        click("Memory")
        expect(loc(".vz-bars .vz-track")).to_have_count(2)
        page.get_by_label("Record playback").uncheck()
        click("Run program")
        expect(console).to_have_text(expected, timeout=20000)
        expect(slider).to_have_count(0)
        page.get_by_label("Record playback").check()
        edit("public class Main { int x = ; }" if lang == "java" else "int main(){ int x = ; }")
        click("Run trace")
        expect(loc(".vz [role=alert]")).to_contain_text("error:", timeout=20000)
        expect(loc(".vz-highlight")).to_have_count(1)
    language.select_option("cpp")
    edit("#include <vector>\nint main() { std::vector<int> a{1,2}; return a.at(3); }")
    run()
    expect(loc(".vz-warning")).to_contain_text("out_of_range")
    language.select_option("java")
    edit("class A { public static void main(String[] args) { while (true) { } } }")
    run()
    expect(loc(".vz-warning").first).to_contain_text("partial")
    click("Call graph")
    example.select_option("checkout")
    page.set_viewport_size({"width": 390, "height": 840})
    language.select_option("java")
    expect(loc(".vz-symbol").first).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.goto(URL.replace("/visualizer", "/dojo"), wait_until="domcontentloaded", timeout=60000)
    page.get_by_role("link", name="Trace predictions").click()
    click("Start quiz")
    expect(loc(".vz-predict")).to_contain_text("After line 4")
    for i, answer in enumerate(["18", "43", "55", "45"]):
        loc(".vz-options").get_by_role("button", name=answer, exact=True).click()
        expect(loc(".vz-answer")).to_contain_text("Correct")
        click("See score" if i == 3 else "Next checkpoint")
    expect(loc(".vz-predict")).to_contain_text("4 of 4 correct")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=shutil.which("chromium"), args=["--no-sandbox"])
        context = browser.new_context(viewport={"width": 1360, "height": 850}, permissions=["clipboard-read", "clipboard-write"])
        exercise(context.new_page())
        browser.close()
        print("Passed all ten graph examples and five playback languages, memory, live calls and Dojo predictions.")
