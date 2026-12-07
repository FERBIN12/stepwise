"""Takes the four Devpost screenshots (1440x900) into shots/.
Run: python tools/screenshots.py  (headless Chromium, DISPLAY=:99, muted)."""
import functools
import http.server
import os
import socketserver
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "shots"
os.environ["DISPLAY"] = ":99"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    OUT.mkdir(exist_ok=True)
    httpd = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{httpd.server_address[1]}/index.html"
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--mute-audio"])
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        page.clock.install()
        page.goto(url)
        page.click("#example-btn")
        page.click("#split-btn")
        page.wait_for_selector("#steps li")
        # tick two steps so progress shows
        page.locator("#steps li input[type=checkbox]").nth(0).check()
        page.locator("#steps li input[type=checkbox]").nth(1).check()
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / "01-prompt-to-steps.png"))

        page.click("#focus-btn")
        page.click("#timer-toggle")
        page.clock.run_for(4 * 60 * 1000 + 12000)  # show a timer part-way through
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / "02-focus-view-timer.png"))
        page.keyboard.press("Escape")

        for t in ("#set-dyslexia", "#set-contrast", "#set-ruler"):
            page.focus(t)
            page.keyboard.press("Space")
        page.evaluate("document.activeElement.blur()")
        page.evaluate("window.scrollTo(0, 120)")
        page.mouse.move(1000, 520)
        page.evaluate("document.getElementById('status').textContent = ''")
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / "03-dyslexia-high-contrast-ruler.png"))

        for t in ("#set-dyslexia", "#set-contrast", "#set-ruler"):
            page.focus(t)
            page.keyboard.press("Space")
        page.focus("#steps li:nth-child(4) [data-action=up]")
        page.keyboard.press("Tab")  # keyboard move so :focus-visible shows
        page.evaluate("document.activeElement.scrollIntoView({block: 'center'})")
        page.mouse.move(0, 0)
        page.evaluate("document.getElementById('status').textContent = ''")
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / "04-keyboard-focus-visible.png"))
        browser.close()
    httpd.shutdown()
    for f in sorted(OUT.glob("*.png")):
        print(f)
    return 0


if __name__ == "__main__":
    sys.exit(main())
