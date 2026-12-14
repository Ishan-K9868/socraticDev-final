"""Play every board against the real practice bank on a local Vite dev server.

DOJO_URL=http://localhost:5173/dojo python frontend/e2e/dojo.py
Requires Playwright for Python and Chromium. No AI credentials or backend needed.
"""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

URL = os.environ.get("DOJO_URL", "http://localhost:5173/dojo")


def run(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(10000)
    page.goto(URL, wait_until="domcontentloaded", timeout=60000)
    loc = page.locator
    expect(loc(".dj-card")).to_have_count(10, timeout=30000)
    bank = page.evaluate("""async () => {
        const game = await import('/src/features/dojo/arcade.ts');
        const {validPuzzle} = await import('/src/features/dojo/generate.ts');
        const {evaluateTranslation} = await import('/src/features/dojo/evaluators/evaluateTranslation.ts');
        const fixture = game.decks("python", game.pairs[0]);
        if (validPuzzle('surgery', fixture.surgery[0], {...fixture.surgery[0], bugs: []})) throw Error('missing bugs');
        if (validPuzzle('faded', fixture.faded[0], {...fixture.faded[0], fullCode: "bad"})) throw Error('bad blanks');
        if (evaluateTranslation('return a - b', 'return a + b').correct) throw Error('operator mismatch');
        for (const lang of ['python','javascript','typescript','java','go','rust','cpp']) {
            const decks = game.decks(lang, game.pairs[0]);
            for (const mode of game.modes) {
                const stages = game.runFor(mode, lang, game.pairs[0]);
                if (!stages.length || stages.length !== new Set(stages.map(s=>s.index)).size) throw Error(mode);
                for (const row of decks[mode]) {
                    if (['parsons', 'eli5', 'surgery','mental','faded','bigo'].includes(mode) && row.language !== lang) throw Error(mode);
                    if (mode === 'parsons' && row.solution.some(line => !line.trim())) throw Error('empty tile');
                    if (!validPuzzle(mode, row, row)) throw Error(lang + ' ' + mode + ' ' + row.title);
                }
            }
        }
        let stats = game.loadProgress();
        for (const day of [1,1,2,3,5]) stats = game.award(stats,'tdd',75,day);
        if (stats.currentStreak !== 1 || stats.longestStreak !== 3 || stats.totalPoints !== 375) throw Error('stats');
        const bank = game.decks('python', game.pairs[0]);
        bank.pattern = bank.pattern.map(r => ({...r, code:game.caseFile(r.code)}));
        return bank;
    }""")

    def click(name):
        page.get_by_role("button", name=name, exact=True).click()

    def game(name):
        loc('[data-game="' + name + '"]').click()
        expect(loc(".dj-board")).to_be_visible()

    def code():
        return "\n".join(loc(".dj-line code").all_text_contents())

    def play(mode):
        puzzles = bank[mode]
        if mode == "faded":
            title = loc(".dj-file").inner_text().split(" · ")[0]
            puzzle = next(x for x in puzzles if x["title"] == title)
            for i, blank in enumerate(puzzle["blanks"]):
                loc(".dj-template input").nth(i).fill(blank["answer"])
            click("Check answers")
        if mode == "surgery":
            puzzle = next(x for x in puzzles if x["buggyCode"] == code())
            for bug in puzzle["bugs"]:
                loc(".dj-line").nth(bug["lineNumber"] - 1).click()
                click(bug["fix"])
        if mode == "parsons":
            tile = loc(".dj-tray").first.locator(".dj-tile").first
            tile.drag_to(loc(".dj-drop"))
            expect(loc(".dj-tray").last.locator(".dj-tile")).to_have_count(1)
            click("Reset")
            puzzle = next(x for x in puzzles if x["title"] == loc(".dj-board h2").inner_text())
            for line in puzzle["solution"]:
                tiles = loc(".dj-tray").first.locator(".dj-tile code")
                tiles.nth(tiles.all_text_contents().index(line)).click()
            click("Check order")
        if mode in ("mental", "pattern", "bigo"):
            source = code()
            if mode == "pattern":
                loc(".dj-line").first.click()
                match = next(x for x in puzzles if x["code"] == source)
                answer = match["correctAnswer"]
            else:
                match = next(x for x in puzzles if x["code"] == source)
                answer = match.get("expectedOutput", match.get("correctComplexity"))
            labels = loc(".dj-choices button").evaluate_all("nodes=>nodes.map(n=>n.lastChild.textContent)")
            page.keyboard.press(str(labels.index(answer) + 1))
            if mode == "bigo":
                expect(page.get_by_label("Input size")).to_be_visible()
            if mode == "mental":
                click("Next →")
                expect(loc(".dj-trace")).to_contain_text("Step 2")
        if mode == "eli5":
            loc("textarea").fill("Imagine a tiny toy shop. Each child chooses a different toy and shows it to a friend.")
            click("Review my story")
            for box in loc(".dj-check input").all():
                box.check()
            click(next(x["answer"] for x in puzzles if x["code"] == code()))
            click("Finish story")
        if mode == "rubber-duck":
            click("Load example")
            click("Start debugging")
            for i, answer in enumerate(["A normal input gives one number.",
                                        "Empty data could break the result.",
                                        "I will test an empty input first."]):
                loc("textarea").fill(answer)
                click("Send answer →" if i < 2 else "Finish debrief")
        if mode == "translation":
            solution = next(x["correctSolution"] for x in puzzles if x["sourceCode"] == code())
            loc("textarea").fill(solution + " + 1")
            click("Check translation")
            expect(loc(".dj-feedback")).to_have_count(0)
            loc("textarea").fill(solution)
            click("Check translation")
        if mode == "tdd":
            problem = next(x for x in puzzles if x["title"] == loc(".dj-board h2").inner_text())
            loc("textarea").fill("# " + " ".join(t["expectedOutput"] for t in problem["testCases"]))
            click("Run tests")
            expect(loc(".dj-test.no").first).to_be_visible()
            loc("textarea").fill(problem["solution"])
            click("Run tests")
        expect(loc(".dj-feedback.yes")).to_be_visible()
        loc(".dj-feedback button").click()

    for i, mode in enumerate(bank):
        page.set_viewport_size({"width": 390 if i % 2 else 1366, "height": 860})
        game(mode)
        if mode == "bigo":
            click("Pause")
            page.keyboard.press("1")
            expect(loc(".dj-feedback")).to_have_count(0)
            click("Resume")
            click("Play untimed")
        rounds = int(loc(".dj-stage strong").inner_text().split("/")[-1])
        for n in range(rounds):
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), mode
            play(mode)
        expect(loc(".dj-summary h1")).to_have_text(f"{rounds}/{rounds} clear")
        click("Back to Dojo")
        print(mode, rounds, "cleared", flush=True)

    loc(".dj-hero button").click()
    for i in range(3):
        click("Skip & reveal →")
        loc(".dj-feedback button").click()
    click("Retry missed (3)")
    expect(loc(".dj-stage strong")).to_have_text("Round 1 / 3")
    click("← Back to Dojo")
    page.reload(wait_until="domcontentloaded")
    expect(loc(".dj-section")).to_contain_text("10/10 cleared")
    print("Checking every reference solution and the worker time limit", flush=True)
    page.evaluate("""async () => {
        const {evaluateTddTests} = await import('/src/features/dojo/evaluators/evaluateTddTests.ts');
        const {TDD_EXAMPLES} = await import('/src/features/dojo/examples/tddExamples.ts');
        const signal = new AbortController().signal;
        for (const p of TDD_EXAMPLES) {
            const rows = await evaluateTddTests(p.solution, p.testCases, signal);
            if (!rows.every(r => r.pass)) throw Error(p.title);
        }
        try {
            await evaluateTddTests("while True: pass", [], signal);
            throw Error('Loop should time out');
        } catch(e) {
            if (!e.message.includes('Time limit')) throw e;
        }
        if(document.querySelector('iframe[sandbox]')) throw Error('Leftover runner');
    }""")
    assert not errors, errors
    print("Dojo passed", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        run(browser.new_page())
        browser.close()
