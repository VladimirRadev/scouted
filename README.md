# SCOUTED: the 60-second esports combine

**Five skill drills. One minute. Every fan leaves with a pro-style scouting report.**

SCOUTED is a booth mini-game for esports events (Cloud9 x JetBrains "Sky's The Limit" hackathon, Category 3: Event
Mini Game). A fan taps the screen, types a callsign, and plays five 10-second drills that test the skills competitive
players actually train. The game then prints a scouting report the way a pro team scouts a prospect: an overall
rating, a player type, a radar chart of five attributes and two scout notes with real numbers. A second monitor shows
the live leaderboard of the day. Everything runs in a browser, on one machine, with no network.

- Play it: `https://vladimirradev.github.io/scouted/` (static build; see [Run it](#run-it) for the booth setup)
- Demo video (2:34): https://youtu.be/JZEvHXnw86g
- Category: **3, Event Mini Game**
- For judges: [JUDGES.md](JUDGES.md) maps each judging criterion to the code, tests and measurements that prove it.

![A bot plays all five drills, then the scouting report](docs/gameplay.gif)

| The scouting report (booth screen) | The take-home card (fan's phone, from the QR code) |
|---|---|
| ![Scouting report: overall 81, Sniper, radar, drafted as today's starting Sniper](docs/report.jpg) | ![Take-home card on a phone](docs/phone-card.jpg) |

![Leaderboard monitor: top ten, today's starting five, latest scout, QR code](docs/board.jpg)

## Why a combine

A booth game has three jobs: keep the line moving, be understood in two seconds, and give the fan something to take
home. SCOUTED answers each one:

| Booth problem | What SCOUTED does |
|---|---|
| The line must move | One run is about 60 seconds: five drills of 8 to 19 s, each with a 1.7 s title card. The report resets itself after 25 s. |
| No time for a tutorial | One input everywhere: point and click (or tap). Each drill has one sentence of instructions. |
| Fans want a reason to come back | A daily leaderboard on a second screen, a "NEW #1" banner, a player type to argue about, and **today's starting five**: one slot per role, so a fan who will never be #1 overall can still be drafted (below). |
| The fan should take something home | A QR code on the report opens the same card on the fan's phone. The card is encoded in the link itself, so no server stores anything. |
| Skills should matter | Each drill measures a skill competitive players train (table below), so the score means something to a gamer. |

### Today's Starting Five

The monitor drafts a starting five, with one fan in each player role. Each slot goes to the fan in that role with the
highest score in its defining drill, rather than the highest overall rating. Franchise Players compete in the role of
their strongest attribute; Undiscovered players have no role yet. Each report shows whether the fan made the roster or
how many points they need to take the slot outright.

Why it matters at a booth: a single #1 changes hands a few times a day, and most fans are far from it. Five role slots,
each decided by one drill, give five times as many fans a target they can reach on the next try ("+4 FLICK to take
the Sniper slot"). It also finishes the scouting story: the report scouts the fan, the monitor drafts the roster.
When the day's list hits its cap of 200 entries, slot holders are kept even if their overall rating is low.

### The five drills

| # | Drill | What the player does | Skill it measures | Score anchor |
|---|---|---|---|---|
| 1 | **Reaction** | Waits for the red screen to turn blue, then clicks. 3 tries; an early click costs a 500 ms penalty. | first-shot reaction | 170 ms average = 100, 470 ms = 0 |
| 2 | **Flick** | Clicks targets that appear far from the previous one, for 10 s. A miss costs half a hit. | flick aim | 17 effective hits = 100, 3 = 0 |
| 3 | **Tracking** | Keeps the cursor (or finger) on an orb that drifts along a smooth random path for 8 s. | tracking | 85% time on target = 100, 15% = 0 |
| 4 | **Shoot / Hold** | Red spikes are enemies, blue shields are teammates. Shoot only enemies. Targets get faster. | target discrimination under time pressure | accuracy x speed; friendly fire counts 1.5x |
| 5 | **Map Awareness** | 2-3 enemy pings flash on an original minimap for 0.9 s; the player taps where they were. 3 rounds. | minimap awareness and recall | 4% average error = 100, 30% = 0 |

The overall rating is the mean of the five drill scores (0-99). The player type comes from the strongest attribute
(Entry Fragger, Sniper, Anchor, Clutch Specialist, Shotcaller), with two special cases: a strong, even profile is a
Franchise Player, a very low one is Undiscovered. All names, art and sounds are original; nothing comes from a Riot
or Valve game.

## Built for repeated booth use

The judging asks for "a complete playable loop" and "suitability for repeated booth use". This is how SCOUTED meets
both, and how it is tested.

**One state machine, one reset path.** `src/core/session.ts` is a pure, clock-driven state machine:
`attract -> callsign -> intro/drill x5 -> results -> attract`. Every way out of a run (finished, walked away, "Next
player", staff close) goes through the same `clearRun()`, so nothing from one player can leak into the next one.

| Situation | What happens |
|---|---|
| Nobody types a callsign for 30 s | back to the attract screen |
| Player walked away: no input for 20 s inside a drill, or two whole drills in a row without input | run aborted, no score saved, back to attract |
| Report screen untouched for 25 s | back to attract (a touch restarts the countdown) |
| Browser storage blocked or full | the game keeps running from memory |
| Leaderboard data corrupted or tampered with (every stored entry is checked: callsign A-Z/0-9, integer scores 0-100, known player type) | the board starts empty and the bad copy is kept under `scouted.board.v1.corrupt` |
| Two game tabs open by mistake | each write re-reads storage first, so neither tab erases the other's scores |
| Staff panel left open | it closes itself after 30 s without input; it cannot be opened during a run |
| Any unexpected error in the frame loop | the loop keeps running and the booth resets to the attract screen |
| Rude callsign | a short blocklist turns it into a guest name; staff can remove any entry from the staff panel |

**Bounded memory and storage.** Particles (240), floating texts (24) and queued feedback events (64 between two
frames) use fixed caps. The leaderboard keeps at most 200 entries per day, 14 days and an all-time top 50, so a busy weekend cannot fill
`localStorage`. Daily slot holders are retained within that cap, even when their overall scores are lower. If staff
remove a holder, the replacement is selected from the entries still retained.

**Soak tests.**
- `tests/session.test.ts` plays **500 back-to-back runs** with a bot player through the real state machine and checks
  that every run finishes exactly once and that nothing survives between players. This test found a real bug during
  development: `(start + 10000) - start` can be `9999.999...` in floating point, so a drill could never end and the
  booth would have frozen on "Shoot / Hold". The fix (compare against the stored end time) has its own regression tests.
- `?soak=N` runs N full bot-played runs in a real browser with the real renderer, DOM screens, leaderboard writes and
  QR codes (24 simulated frames per animation frame): 300 runs, 0 errors, see [Soak result](#soak-result).

**Works without Wi-Fi.** There is no backend. The leaderboard lives in `localStorage`; the monitor page reads the
same storage and gets updates through `BroadcastChannel`, the `storage` event and a 3-second poll. A service worker
caches both pages after the first load, so a tablet in kiosk mode keeps working offline.

## Run it

```bash
npm ci --ignore-scripts      # no install scripts are needed
npm test                     # 111 unit tests (Vitest)
npm run booth                # production build served on http://127.0.0.1:4173
```

At the booth:
1. Open `http://127.0.0.1:4173/?kiosk` on the play screen (mouse or touch screen). The first tap goes fullscreen.
2. Open the staff panel (tap the top-left corner three times, or press `Ctrl+Shift+S`) and click **Open leaderboard
   monitor**. Drag that window to the second screen and press F11.
3. In the staff panel, set the event name, turn sound on or off, export the day as CSV, or remove an entry.

Other modes: `?autoplay=0.7&name=NOVA` lets a bot play one run with a visible cursor (used for the demo video);
`?soak=300` runs the browser endurance test; `index.html#card=...` shows a take-home card.

## Soak result

`?soak=300`, production build, run on two machines. The driver forced a garbage collection and read the retained JS
heap through the DevTools protocol every 5 seconds. The second run (19 December 2026) includes Today's Starting Five
and its monitor panel; its raw output is [`docs/soak-300-runs-m4.json`](docs/soak-300-runs-m4.json).

| Measure | Chrome 158, Linux (WSL2 on a Windows 10 laptop), 30 Nov 2026 | Chrome 159, macOS (Apple M4 Max), 19 Dec 2026 |
|---|---|---|
| Runs completed | 300 of 300 (about 310 minutes of simulated booth play) | 300 of 300 (about 310 minutes of simulated booth play, 6 min 3 s of wall time) |
| Errors | 0 | 0 |
| Retained JS heap after GC | 1.3 MB after run 2, 1.8 MB after run 62, 2.1 MB after run 283 (max sample 2.6 MB) | 1.4 MB after run 4, 1.75 MB after run 60, 2.02 MB after run 300 (max sample 2.67 MB) |
| Render time per animation frame (24 simulated frames + 1 drawn frame) | p50 0.3 ms, p95 0.8 ms, p99 2.3 ms | p50 0.3 ms, p95 0.8 ms, p99 5 ms |
| DOM nodes at the end | 102 | 103 |

After the first 60 runs the heap grows by about 1.1-1.4 KB per run on both machines. That is the size one would expect
from the leaderboard filling up toward its cap of 200 entries per day (each entry is kept as an object and inside the
saved JSON); this cause is an inference, not a measurement. The single 2.67 MB sample on the Mac (run 134) fell back to
1.99 MB at the next sample.

## Architecture

```
src/core/          pure TypeScript, no DOM, 100% of the game rules, all unit-tested
  drills/*.ts      the five drills as clock-driven models: start / update(now) / pointerDown / result
  scoring.ts       score curves (0-100) per drill
  report.ts        overall rating, tier, player type, scout notes, callsign rules
  session.ts       the booth state machine (idle resets, play again, next player)
  bot.ts           a simulated player with a skill level (attract demo, soak tests, demo video)
  leaderboard.ts   bounded offline leaderboard (daily, all-time, CSV export, recovery)
  share.ts         the take-home card encoded in the URL, with a checksum
src/ui/            canvas renderer, DOM screens, Web Audio synth, radar chart (SVG)
src/main.ts        game page: wiring, input, staff panel, autoplay and soak modes
src/board.ts       leaderboard monitor page
public/sw.js       offline cache
```

Drills receive time as an argument instead of reading a clock, so the tests replay a drill frame by frame with exact
inputs, and the soak mode can run the real game faster than real time.

## JetBrains tools

Three JetBrains tools worked on this project, all licensed with the hackathon's All Products Pack and AI Ultimate codes:
**WebStorm 2026.3** (the IDE), **JetBrains Air** (an agent session inside WebStorm) and **Junie** (JetBrains' coding
agent, CLI 26.12.2). The full story is in [AI_SHOWCASE.md](AI_SHOWCASE.md). Evidence in this repository:

| What | Where to see it |
|---|---|
| Shared project settings: `dist/` and the local code graph excluded from indexing, `public/` marked as a resource root (so `./icon.svg` and `./manifest.webmanifest` resolve in the HTML), a project dictionary with the game's words (callsign, shotcaller, ...) | [`.idea/`](.idea) (personal workspace files are git-ignored) |
| Shared run configurations: **All tests (Vitest)**, **npm build**, **npm booth**, **npm dev**, **npm typecheck** | [`.run/`](.run) |
| The whole suite in WebStorm's Vitest test runner: **98 of 98 tests passed** in 5.9 s (the suite at that commit; 111 tests today) | [`docs/webstorm-vitest.png`](docs/webstorm-vitest.png), the demo video |
| **Code > Inspect Code** over the whole project: 34 warnings, 10 weak warnings, 2 grammar errors, 76 typos, 3 style suggestions | [`docs/webstorm-inspect-code.png`](docs/webstorm-inspect-code.png), the demo video |
| **JetBrains Air** session in WebStorm: one test for an untested booth rule (two silent drills in a row abort the run), proven to fail when the rule is broken | commit 3bf74d9, video https://youtu.be/35vjUYYDWrA |
| **Junie** built the Starting Five feature from a written task: `src/core/roster.ts`, its 8 tests, the monitor panel, the report line and the day-cap rule (111 tests pass after it) | [`.junie/guidelines.md`](.junie/guidelines.md), [`.junie/sessions/`](.junie/sessions) (task text and Junie's full output) |

What the inspection changed (commit "Fix WebStorm Inspect Code findings"):
- The service worker wrote responses into its cache without waiting for the write (`ES6MissingAwait`); it now calls
  `event.waitUntil(cache.put(...))`, so the browser keeps the worker alive until the copy for offline use is stored.
- The leaderboard loader threw an exception only to catch it two lines later (`ExceptionCaughtLocallyJS`); it is now
  plain control flow, with the same recovery path for a corrupted copy.
- Dead code removed: a CSS rule for a keypad key that no longer exists, an unused test helper; a field made `readonly`;
  a redundant initializer removed.
- The deliberate `+ 0` in the score curve (it turns `-0` into `0`) is kept and marked with a `noinspection` comment.

What is left in the report and why it is not a defect: `font-family: var(--display)` (the custom property already ends
in a generic family, the inspection cannot see through `var()`), CSS classes that TypeScript adds through template
strings, service-worker globals (`clients`, `skipWaiting`) that the IDE does not type in a plain `.js` file, and
British spellings.

## Original content and privacy

- All graphics are drawn at runtime on a canvas or as SVG; all sounds are synthesized with the Web Audio API; fonts
  are the system fonts. No third-party art, sound or game names.
- The game stores only a callsign (A-Z, 0-9, up to 8 characters) and the scores, on the booth device. The QR link
  carries the card in the URL fragment, which browsers never send to a server.

## License

MIT, see [LICENSE](LICENSE).
