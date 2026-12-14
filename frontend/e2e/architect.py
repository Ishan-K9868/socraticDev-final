"""Play the full course on a running local frontend.

ARCHITECT_URL=http://localhost:5173/architect python e2e/architect.py
Requires Playwright, Chromium and Node 22.6+ for the TypeScript fixtures.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess

from playwright.sync_api import sync_playwright, expect


URL = os.environ.get("ARCHITECT_URL", "http://localhost:5173/architect")
fixtures = json.loads(subprocess.check_output([
    "node", "--experimental-strip-types", "--input-type=module", "-e",
    """import {course} from './src/features/architect/course.ts';
       import {blocks} from './src/features/architect/model.ts';
       console.log(JSON.stringify({course,blocks}));"""
], cwd=Path(__file__).resolve().parents[1]))


def exercise(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(9000)
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    loc = page.locator

    def button(label):
        return page.get_by_role("button", name=label, exact=True)

    def click(label):
        button(label).click()

    expect(loc(".ac-card")).to_have_count(12, timeout=30000)
    click("Advanced")
    expect(loc(".ac-card")).to_have_count(3)
    click("All suites")
    page.get_by_placeholder("Search missions").fill("orbital")
    expect(loc(".ac-card")).to_have_count(1)
    page.get_by_placeholder("Search missions").clear()
    for i in range(12):
        button("Guide").nth(i).click()
        expect(loc("dialog")).to_be_visible()
        loc(".ac-choices button").first.click()
        expect(loc("dialog [role=status]")).to_be_visible()
        page.keyboard.press("Escape")
    page.get_by_text("Start building").click()
    for lesson in fixtures["course"]:
        expect(loc(".ac-brief h1")).to_have_text(lesson["title"])
        print(lesson["id"], flush=True)
        click("Guide")
        page.get_by_text("Reveal a worked design").click()
        expect(loc(".ac-route span")).to_have_count(len(lesson["example"])+1)
        click("Close")
        if lesson["id"] == "hello":
            expect(button("Run test")).to_be_disabled()
            click("Add App server")
            click("Undo")
            expect(button("Add App server")).to_be_visible()
            # A drop near an existing block must leave both ports accessible.
            click("Add App server")
            page.wait_for_timeout(300)
            button("Add Database").drag_to(loc(".ac-board"), target_position={"x":770, "y":180})
            expect(loc(".ac-pool")).to_have_count(3)
            page.wait_for_timeout(300)
            for first, second in [("client", "app"), ("app", "db")]:
                start = loc(f'[data-id="{first}"] .source').bounding_box()
                end = loc(f'[data-id="{second}"] .target').bounding_box()
                page.mouse.move(start["x"]+5, start["y"]+5)
                page.mouse.down()
                page.mouse.move(end["x"]+5, end["y"]+5, steps=12)
                page.mouse.up()
            expect(button("Run test")).to_be_enabled()
            click("Reset starter")
        if lesson["id"] == "lunch":
            click("Run test")
            click("Pause")
            click("Inspect second 9")
            expect(loc(".ac-stats")).to_contain_text("30 dropped")
            click("Trace second 9")
            expect(loc("dialog .ac-trace")).to_contain_text("30 dropped")
            click("Next")
            expect(loc("dialog .ac-trace")).to_contain_text("Second 10")
            click("Close")
            click("Play")
            click("Skip to report")
            expect(loc(".ac-brief")).to_contain_text("Try another design")
        starter = lesson["starter"]
        target = lesson["example"]
        for kind in starter.keys() - target.keys():
            click("Select " + fixtures["blocks"][kind][0])
            click("Remove block")
        for kind, count in target.items():
            if starter.get(kind) == count:
                continue
            click(("Select " if kind in starter else "Add ") + fixtures["blocks"][kind][0])
            delta = count - starter.get(kind, 2 if kind=="shard" else 1)
            for _ in range(abs(delta)):
                click("Increase units" if delta > 0 else "Decrease units")
        click("Wire route")
        expect(loc(".react-flow__edge")).to_have_count(len(target))
        click("Run test")
        click("Skip to report")
        expect(loc(".ac-brief")).to_contain_text("All targets met")
        if lesson["id"] == "hello":
            page.reload(wait_until="domcontentloaded")
            expect(loc(".ac-brief")).to_contain_text("Best · 24 cr")
            expect(loc(".ac-pool")).to_have_count(3)
            click("Run test")
            expect(loc(".ac-brief")).to_contain_text("All targets met", timeout=12000)
        loc(".ac-brief a.ac-primary").click()

    expect(loc(".ac-mission.won")).to_have_count(36)
    expect(loc(".ac-hero")).to_contain_text("Course complete")
    page.get_by_text("Free lab", exact=True).click()
    click("Edit workload")
    page.get_by_label("Copy mission").select_option("orbital")
    click("Copy to lab")
    expect(loc(".ac-pool")).to_have_count(8)
    click("Edit workload")
    page.get_by_label("Peak rps", exact=True).fill("1800")
    click("Apply settings")
    click("Run test")
    click("Skip to report")
    expect(loc(".ac-brief")).to_contain_text("Try another design")
    page.set_viewport_size({"width":390, "height":844})
    click("Switch to light mode")
    click("Reset starter")
    click("Add Balancer")
    click("Select App server")
    click("Increase units")
    click("Add Read replica")
    click("Wire route")
    click("Run test")
    click("Skip to report")
    expect(loc(".ac-brief")).to_contain_text("All targets met")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("link",name="Course",exact=True).click()
    expect(loc(".ac-mission.won")).to_have_count(36)
    click("Foundations")
    loc(".ac-mission").first.click()
    click("Reset starter")
    click("Add App server")
    click("Add Database")
    click("Wire route")
    click("Run test")
    click("Skip to report")
    expect(loc(".ac-brief")).to_contain_text("All targets met")
    assert not errors, errors
    print("All 36 builds, recovery, persistence and lab passed.")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        exercise(browser.new_page(viewport={"width": 1440, "height": 920}))
        browser.close()
