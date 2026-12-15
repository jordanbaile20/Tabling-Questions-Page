# Tabling-Questions-Page

A short, mobile-first quiz for community outreach tabling events. Visitors scan a QR code, answer two quick questions about suicide prevention research and the 988 and 211 services, then show the completion screen at the table to receive a prize entry.

Built for Contact Community Services.

## Features

- Two random questions per play (at least one 988/211 question and one research-concept question), with shuffled answer order and no repeats
- "Skip this question" button to swap a question (locks briefly after each skip so it can't be tapped repeatedly)
- Short research-based explanation after each answer
- Completion screen with a live "finished 0:42 ago" counter, one-tap Call/Text buttons, and a resources accordion (the ticket survives a reload until "Try again")
- A slim "Need help now? Call 988 / Text 988" bar on every screen
- "All Questions & Answers" accordion showing the correct (✓) and incorrect (✗) option for every question

## Files

- `index.html`: page shell
- `styles.css`: all styling
- `questions.js`: the question pool (edit this to add or change questions)
- `help.js`: definition bubbles for `[[terms]]` and the "Need a hint?" toggle
- `script.js`: settings and quiz flow
- `drag.js`: touch drag effect (card follows your finger and springs back); delete it and its `<script>` tag in `index.html` to remove it
- `ContactLogo-Final.png`: logo (hidden if missing; resized to 960px wide)
- `favicon.png`, `apple-touch-icon.png`: icons

## Running locally

No build step. Open `index.html` in a browser, or run `python3 -m http.server 8000` in the project folder and visit `http://localhost:8000`.

## Editing questions

Questions are in the `questions` array in `questions.js`:

    {
        question: "Which is more accurate?",
        options: ["Option A", "Option B"],
        correct: 1,   // index of the correct option (0 or 1)
        topic: "concept",   // "services" (988/211) or "concept"
        explanation: "Shown after answering. HTML like <strong> is allowed."
    }

Every question needs a `topic`. "Skip this question" swaps in a question of the same topic, so the mix is always kept. Always use two options, keep them parallel in form and length, and change `TOTAL_QUESTIONS` to adjust how many are shown per play.

## Hints and definitions

- `hint`: optional one-line nudge on each question, shown behind "Need a hint?" (don't give the answer away)
- `[[term]]` in a question or explanation gives that word a dotted underline and a definition bubble; add the definition to `GLOSSARY` in `questions.js`
- Keep jargon out of answer options (tapping a term there would also answer the question) and define it in the explanation instead
- Emphasis: one `<strong>` phrase per explanation at most; dotted underline is reserved for definitions

## Settings (top of `script.js`)

- `TOTAL_QUESTIONS`: questions per play
- `IDLE_RESET`: ms of inactivity before returning to the welcome screen (only active with `?kiosk`)
- `SKIP_COOLDOWN`: ms the Skip button stays locked after a skip
- The completion screen shows a completion time so staff can tell it's fresh. Prizes are for participation, not correct answers.

## URL options

- `?e=armory-dec`: labels every tracked event with a `tag`, so one sheet can compare events (use a different QR code per event)
- `?kiosk`: for a shared table tablet; resets to the welcome screen after `IDLE_RESET`. Visitors' own phones never auto-reset
- `?notrack`: turns tracking off (also off automatically on localhost/file://)

## Tracking notes

The Apps Script endpoint receives `time, playId, event, ...data` and, when `?e=` is used, a trailing `tag`. Check your script reads fields by key, not position. Wrap the sheet write in `LockService.getScriptLock()` so many phones at once don't collide, and log nothing identifying (the welcome screen promises anonymity).

## Notes

After editing CSS or JS, hard refresh before testing, since browsers cache stylesheets. Test the full flow on a real phone before each event.
