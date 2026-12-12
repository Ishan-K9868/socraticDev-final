"""Run with a disposable local database and Playwright for Python. Creates three attempts."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1440, "height": 920})
    page.set_default_timeout(60000)
    page.goto(os.getenv("ARENA_URL", "http://localhost:5173/arena"), wait_until="domcontentloaded")

    def replace_file(name, text):
        page.get_by_role("button", name=name).first.click()
        page.locator(".monaco-editor .view-lines").first.click()
        page.keyboard.press("Control+a")
        page.keyboard.insert_text(text)
        page.locator(".ar-sidebar").get_by_text(name + " •", exact=False).wait_for()

    def submit():
        page.get_by_text("Submit →").click()
        page.get_by_text("Grade submission").click()
        page.get_by_text("Report", exact=True).wait_for()

    expect(page.locator(".ar-row")).to_have_count(50, timeout=45000)
    page.get_by_text("Two receipts for one payment", exact=True).click()
    page.get_by_text("Start challenge").click()
    replace_file(
        "policy.py", "def receipt_key(customer, payment, delivery): return customer, payment"
    )
    replace_file(
        "feature.py", "def extend(data, result): return {k:result.count(k) for k in result}"
    )
    page.get_by_text("Saved · Learn").wait_for()
    page.wait_for_function("document.querySelector('.ar-bar').innerText.includes('Library')")
    page.reload(wait_until="domcontentloaded")
    page.get_by_text("Run tests").click()
    page.get_by_text("4 / 4 passed").wait_for()
    page.get_by_role("button", name="checks.json").click()
    page.get_by_label("Personal tests JSON").fill('[[[["u",3,1],["u",3,2]],["u"]]]')
    submit()
    page.get_by_text("100 / 100 · Mastered").wait_for()
    page.get_by_text("← Library").click()
    page.get_by_text("Mock loop", exact=True).click()
    page.get_by_text("Two accounts become one", exact=True).click()
    page.get_by_text("Start mock loop").click()
    page.get_by_text("Peak unique traffic", exact=False).wait_for()
    submit()
    page.get_by_text("Start repair →").click()
    page.get_by_role("button", name="feature.ts").wait_for()
    expect(page.locator(".ar-timer")).to_be_visible()
    expect(page.get_by_text("Reveal hint")).to_have_count(0)
    page.get_by_text("Run tests").click()
    page.get_by_text("1 / 4 passed").wait_for()
    browser.close()
    print(
        "Passed: Python repair, extension, reload, regression, report, mock loop and TypeScript runner"
    )
