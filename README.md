# StepWise

**One small step at a time. Everything stays in your browser.**

Live app: https://ferbin12.github.io/stepwise/

StepWise helps students who find long assignment prompts hard to start (many students with ADHD, dyslexia or autism describe this as "task paralysis"). Paste the instructions from your teacher and StepWise turns them into a short checklist of plain-language steps, each with a time guess you can edit. Then a focus mode shows one step and a timer, so only that step matters right now.

![Prompt turned into steps](docs/01-prompt-to-steps.png)

## What it does

- **Breaks a prompt into steps.** A deterministic, rule-based splitter (not an AI model): list items and sentences become action steps, lead-ins like "Students must" are removed, long words are swapped for plain ones, and anything that is not an action goes to "Things to remember" so nothing is thrown away. It finds the due date, word count, page length and number of sources.
- **Time guesses with a reason.** Every step shows "About N min" and a "Why this time?" note that explains the rule used (verb category, words/pages/sources rate). Long writing steps are split into chunks of about 250-300 words. All estimates are editable.
- **Focus mode.** One step, one big timer (pause, add 5 minutes, reset), read the step aloud, mark done and go to the next. Esc leaves focus mode.
- **Reading supports.** Easier reading (wider letter, word and line spacing), high contrast, a line ruler that follows the pointer and the keyboard focus, text size 80-180%, optional gentle timer chime.
- **Read aloud** with the browser's built-in Web Speech API (hidden if the browser has none).
- **Save as .txt and Print** a clean checklist.
- **Private by design.** No account, no server, no analytics. A Content-Security-Policy with `connect-src 'none'` stops the page from sending anything anywhere. Steps and settings are kept in localStorage on your device only. Works offline after the first visit (service worker caches only the app's own files).

| Focus mode | Easier reading + high contrast + line ruler | Keyboard focus |
|---|---|---|
| ![Focus](docs/02-focus-view-timer.png) | ![Reading supports](docs/03-dyslexia-high-contrast-ruler.png) | ![Keyboard](docs/04-keyboard-focus-visible.png) |

## Accessibility checks (run, not claimed)

`tests/browser_smoke.py` serves the app, drives it in headless Chromium **with the keyboard only**, and runs axe-core (WCAG 2.0/2.1/2.2 A + AA + best practice) in four states: empty page, step list, focus view, easier reading + high contrast. Latest run:

```
axe [empty page]: 41 rules passed, 0 serious/critical, 0 minor/moderate
axe [steps list]: 46 rules passed, 0 serious/critical, 0 minor/moderate
axe [focus view]: 34 rules passed, 0 serious/critical, 0 minor/moderate
axe [dyslexia + high contrast]: 46 rules passed, 0 serious/critical, 0 minor/moderate
SMOKE PASS {"axe_serious_critical": 0, "console_errors": 0, "external_requests": 0}
```

Automated checks find only part of accessibility problems; this has not yet been tested with screen-reader users, and feedback from neurodivergent students is very welcome (open an issue).

## Run it

```
git clone https://github.com/FERBIN12/stepwise && cd stepwise
python3 -m http.server 8000        # then open http://localhost:8000
npm install && npm test            # 30 unit tests (node --test); optional
```

Browser test: `pip install playwright && python tests/browser_smoke.py`.

## How it is built

Plain HTML, CSS and JavaScript modules, no framework and no build step.

- `js/splitter.js`: prompt to steps (rules listed at the top of the file)
- `js/extract.js`: due date, word/page/source counts
- `js/estimate.js`: time heuristic per step
- `js/timer.js`, `js/speech.js`, `js/chime.js`, `js/exporter.js`, `js/store.js`
- `tests/`: unit tests + keyboard/axe browser smoke test

Limits: the splitter is rule-based English only, so unusual prompts can produce odd steps; you can edit, reorder, add and delete any step.

## Credits and honesty

- Built for Hack4Service: AcessHack (December 2026) during the event window.
- Built with **Claude Code (an AI coding agent) directed by Ferbin Richard**. Ferbin set the goal, the design rules and the checks; the agent wrote most of the code; every feature above was run and tested.
- axe-core (MPL-2.0) by Deque Systems is used only as a development test dependency.
- Fonts: system fonts only.

License: MIT
