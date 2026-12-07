"""Browser smoke test for StepWise.

Serves the folder on a local port, opens index.html in headless Chromium
(Playwright), drives it with the keyboard only, and runs axe-core
(node_modules/axe-core) in four states. Fails on any serious or critical
axe violation, any console error, or any request that leaves localhost.

Run:  python tests/browser_smoke.py   (needs: pip install playwright; npm install)
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
AXE = ROOT / "node_modules" / "axe-core" / "axe.min.js"
os.environ["DISPLAY"] = ":99"  # never draw on the user's own screen
LAUNCH_ARGS = ["--mute-audio"]
TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(ROOT))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def run_axe(page, label):
    page.add_script_tag(url="/node_modules/axe-core/axe.min.js")  # same origin, so the page CSP allows it
    res = page.evaluate("(tags) => axe.run(document, { runOnly: { type: 'tag', values: tags } })", TAGS)
    bad = [v for v in res["violations"] if v["impact"] in ("serious", "critical")]
    minor = [v for v in res["violations"] if v["impact"] not in ("serious", "critical")]
    print(f"  axe [{label}]: {len(res['passes'])} rules passed, "
          f"{len(bad)} serious/critical, {len(minor)} minor/moderate"
          + (f" ({', '.join(v['id'] for v in minor)})" if minor else ""))
    for v in bad:
        print(f"    FAIL {v['id']} ({v['impact']}): {v['help']}")
        for n in v["nodes"][:3]:
            print(f"      {n['target']}: {n['failureSummary'][:200]}")
    return bad


def main():
    assert AXE.exists(), "run npm install first (axe-core)"
    httpd = serve()
    url = f"http://127.0.0.1:{httpd.server_address[1]}/index.html"
    failures = []
    errors, outside = [], []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=LAUNCH_ARGS)
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
        page = ctx.new_page()
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: (not r.url.startswith(f"http://127.0.0.1:{httpd.server_address[1]}")
                                      and not r.url.startswith(("data:", "blob:"))) and outside.append(r.url))
        page.goto(url)
        page.wait_for_selector("#prompt")

        failures += run_axe(page, "empty page")

        # Keyboard only: skip link, example, split.
        page.keyboard.press("Tab")
        assert page.evaluate("document.activeElement.className") == "skip-link", "first Tab should reach skip link"
        page.focus("#example-btn")
        page.keyboard.press("Enter")
        assert "Essay 2" in page.input_value("#prompt")
        page.focus("#split-btn")
        page.keyboard.press("Enter")
        page.wait_for_selector("#steps li")
        n = page.locator("#steps li").count()
        print(f"  example split into {n} steps; status: {page.text_content('#status')!r}")
        assert n >= 8, "expected a real checklist"
        assert page.evaluate("document.activeElement.id") == "steps-h", "focus should move to the steps heading"

        # Reorder with keyboard: move step 2 down, focus stays on the moved step's button.
        first_two = page.locator("#steps li textarea").evaluate_all("els => els.slice(0,2).map(e => e.value)")
        page.focus("#steps li:nth-child(2) [data-action=down]")
        page.keyboard.press("Enter")
        after = page.locator("#steps li textarea").evaluate_all("els => els.slice(0,3).map(e => e.value)")
        assert after[2] == first_two[1], "step 2 should now be step 3"
        assert page.evaluate("document.activeElement.dataset.action") == "down"

        # Mark a step done with Space, check progress text (not colour only).
        page.focus("#steps li:nth-child(1) input[type=checkbox]")
        page.keyboard.press("Space")
        assert page.text_content("#progress-label").startswith("1 of"), page.text_content("#progress-label")
        assert "Done" in page.text_content("#steps li:nth-child(1) .tags")

        # Add a step.
        page.focus("#add-text")
        page.keyboard.type("Email my teacher a question")
        page.keyboard.press("Enter")
        assert page.locator("#steps li").count() == n + 1

        failures += run_axe(page, "steps list")

        # Focus mode, timer start/pause, Esc to exit.
        page.focus("#focus-btn")
        page.keyboard.press("Enter")
        assert page.is_visible("#focus-view") and not page.is_visible("#site-header")
        page.focus("#timer-toggle")
        page.keyboard.press("Enter")
        page.wait_for_timeout(1300)
        clock = page.text_content("#clock")
        announced = page.text_content("#timer-announce")
        print(f"  focus timer after ~1.3 s: {clock}; announced: {announced!r}")
        assert "Timer started" in announced
        assert page.text_content("#timer-toggle") == "Pause timer"
        failures += run_axe(page, "focus view")
        page.keyboard.press("Enter")  # pause
        page.keyboard.press("Escape")
        assert not page.is_visible("#focus-view") and page.is_visible("#site-header")

        # Reading supports.
        for toggle in ("#set-dyslexia", "#set-contrast"):
            page.focus(toggle)
            page.keyboard.press("Space")
        page.focus("#size-up")
        page.keyboard.press("Enter")
        assert page.text_content("#size-value") == "110%"
        assert page.evaluate("document.documentElement.className").split() == ["dyslexia", "contrast"]
        failures += run_axe(page, "dyslexia + high contrast")

        # Saved in this browser only: reload keeps the steps and settings.
        page.reload()
        page.wait_for_selector("#steps li")
        assert page.locator("#steps li").count() == n + 1
        assert page.is_checked("#set-contrast")
        print(f"  reload: {n + 1} steps and settings restored from localStorage")

        browser.close()
    httpd.shutdown()

    if errors:
        print("  console errors:", errors)
    if outside:
        print("  requests outside localhost:", outside)
    ok = not failures and not errors and not outside
    print("SMOKE", "PASS" if ok else "FAIL",
          json.dumps({"axe_serious_critical": len(failures), "console_errors": len(errors), "external_requests": len(outside)}))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
