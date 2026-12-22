# SIGNED: get signed in sixty seconds

**A fan plays five short drills. The best of the day in each role signs a contract, and the big screen stops everything
to announce the new player.**

SIGNED is a booth mini-game for esports events (Cloud9 x JetBrains "Sky's The Limit" hackathon, Category 3: Event Mini
Game). It has five places, one per role. A fan types a call sign, plays for a minute, and if nobody was better in that
role today, a contract comes up on the screen. The fan signs it with a finger or the mouse, a rubber stamp falls, and the
second screen shows a full-screen poster: SIGNED, the call sign in huge letters, the role, the score, the signature. When
somebody better comes, the screen says who is released and who takes the place. Everything runs in a browser on one
machine. There is no backend, and after the first load it needs no Wi-Fi.

- Play it: https://vladimirradev.github.io/scouted/ ("Watch one signing" shows a recorded run in 15 seconds)
- Big screen: https://vladimirradev.github.io/scouted/board.html in a second window of the same browser
- Demo video (2:02): https://youtu.be/s4bzi8w1tD4
- For judges: [JUDGES.md](JUDGES.md) maps each judging criterion to the code, tests and measurements that prove it.

The game was called SCOUTED until 22 December 2026. The drills, the scoring and the rule that decides who gets a place are
the same; the signing, the look and the big screen are new.

![A test bot plays the drills, signs the contract and appears on the big screen](docs/gameplay.gif)

| The big screen when somebody signs | The five places between two signings |
|---|---|
| ![Full-screen poster: NOVA, SNIPER, 66 of 100 points, with signature and red SIGNED stamp](docs/signed.jpg) | ![Five signed contracts side by side, each with the score to beat](docs/board.jpg) |
| **Somebody better came** | **All five places are taken** |
| ![The poster of NOVA with an orange RELEASED stamp](docs/released.jpg) | ![Team photo: five drawn players with their numbers and call signs](docs/team.jpg) |
| **The contract, signed by hand** | **The poster on the fan's phone** |
| ![Contract with a signature line](docs/contract.jpg) | <img src="docs/phone-card.jpg" alt="The same poster on a phone, with buttons to share it and save it" width="230"> |

All players in these pictures are the test bot or sample data.

## Why a signing

| Booth problem | What SIGNED does |
|---|---|
| Many booth games end with a number that nobody remembers | It ends with a moment: a contract, a stamp, your name on the big screen. |
| The people in the queue have nothing to watch | Every signing stops the big screen for nine seconds, visible from across the hall. |
| One number one means that most fans have no chance | Five places, one per role, each decided by one drill. In the demo video (sample data) NOVA has only the fourth-best total, 66 of 100, but nobody aimed better, so NOVA is signed. |
| No reason to come back | A place can be lost. The big screen shows the score to beat, and the report says how many points are missing. |
| The fan should take something home | A QR code opens the same poster on the phone, with the fan's own signature. The poster is inside the link itself, so no server stores it; the phone needs the public page and internet to open it. |
| The line must move | One run is about 60 seconds. The result resets itself after 25 seconds without a touch. |
| No time for a tutorial | One input everywhere: point and click, or tap. Each drill has one sentence of instructions. |

### Who gets a place

Each of the five roles belongs to one drill. The place goes to the fan in that role with the highest score in that drill,
not to the highest total. Franchise Players compete in the role of their strongest skill; a total below 30 has no role yet.
Everybody else gets the same poster with a blue TRIED OUT stamp and a line like "6 more FLICK points and NOVA is
released. Then the SNIPER place is yours."

### What the big screen announces

`src/core/signings.ts` decides it, as plain rules with tests: signed, released and replaced, team complete. While a fan
still holds the pen, the place says SIGNING NOW. When staff removes a name, its poster comes down at once, and the fan
who moves up is not announced as a signing.

### Names on a public screen

- A filter refuses insults in several languages, also with digits as letters or stretched letters (SH1T, FUUUCK), and
  a few company, team and game names, because "SIGNED: ..." must not look like real team news. It lets NIGHT, GRAPE and
  CLASSIC pass ([tests](tests/blocklist.test.ts)). No filter catches everything.
- So staff has the last word: one click on **Remove** takes a name off both screens and blocks it for the day.
- Every poster and every contract says that this is a booth game and not a real player contract.

### The five drills

| # | Drill | What the player does | Skill it measures | Score anchor |
|---|---|---|---|---|
| 1 | **Reaction** | Waits for the paper to turn blue, then clicks. 3 tries; an early click costs a 500 ms penalty. | first-shot reaction | 170 ms average = 100, 470 ms = 0 |
| 2 | **Flick** | Clicks targets that appear far from the previous one, for 10 s. A miss costs half a hit. | flick aim | 17 effective hits = 100, 3 = 0 |
| 3 | **Tracking** | Keeps the cursor (or finger) on a disc that drifts along a smooth random path for 8 s. | tracking | 85% time on target = 100, 15% = 0 |
| 4 | **Shoot / Hold** | Red spikes are enemies, blue shields are teammates. Shoot only enemies. Targets get faster. | target discrimination under time pressure | accuracy x speed; friendly fire counts 1.5x |
| 5 | **Map Awareness** | 2-3 enemy pings flash on an original minimap for 0.9 s; the player taps where they were. 3 rounds. | minimap awareness and recall | 4% average error = 100, 30% = 0 |

The overall rating is the mean of the five drill scores (0-99). The player type comes from the strongest attribute
(Entry Fragger, Sniper, Anchor, Clutch Specialist, Shotcaller), with two special cases: a strong, even profile is a
Franchise Player, a very low one is Undiscovered. All names, art and sounds are original; nothing comes from a Riot
or Valve game.

## Built for repeated booth use

The judging asks for "a complete playable loop" and "suitability for repeated booth use". This is how SIGNED meets
both, and how it is tested.

**One state machine, one reset path.** `src/core/session.ts` is a pure, clock-driven state machine:
`attract -> callsign -> intro/drill x5 -> results -> attract`. Every way out of a run (finished, walked away, "Next
player", staff close) goes through the same `clearRun()`, so nothing from one player can leak into the next one.

| Situation | What happens |
|---|---|
| Nobody types a callsign for 30 s | back to the attract screen |
| Player walked away: no input for 20 s inside a drill, or two whole drills in a row without input | run aborted, no score saved, back to attract |
| The fan walks away with the contract open | after 25 s the place counts, with the typed name instead of a signature |
| The fan holds the pen for very long | after 27 s the drawing so far is the signature |
| Result screen untouched for 25 s | back to the first screen (a touch restarts the countdown) |
| Staff removes a name while its poster is on the big screen | the poster is gone at once (within 0.1 s in the browser check) |
| Browser storage blocked or full | the game keeps running from memory |
| Leaderboard data corrupted or tampered with (every stored entry is checked: call sign A-Z/0-9, integer scores 0-100, known player type, well-formed signature) | the board starts empty and the bad copy is kept under `scouted.board.v1.corrupt` |
| Storage full in the middle of the day | the booth screen keeps every player and signature in memory |
| The booth stays on overnight | both screens start the new day by themselves |
| Two game tabs open by mistake | each write re-reads storage first, so neither tab erases the other's scores |
| Staff panel left open | it closes itself after 30 s without input; it cannot be opened during a run |
| Any unexpected error in the frame loop | the loop keeps running and the booth resets to the attract screen |
| Rude call sign | refused with a friendly line; staff can remove any entry and block the name for the day |

**Bounded memory and storage.** Particles (240), floating texts (24) and queued feedback events (64 between two
frames) use fixed caps. The leaderboard keeps at most 200 entries per day, 14 days and an all-time top 50, so a busy weekend cannot fill
`localStorage`. Daily slot holders are retained within that cap, even when their overall scores are lower. If staff
remove a holder, the replacement is selected from the entries still retained. A signature is stored in at most 132
characters.

**Soak tests.**
- `tests/session.test.ts` plays **500 back-to-back runs** with a bot player through the real state machine and checks
  that every run finishes exactly once and that nothing survives between players. This test found a real bug during
  development: `(start + 10000) - start` can be `9999.999...` in floating point, so a drill could never end and the
  booth would have frozen on "Shoot / Hold". The fix (compare against the stored end time) has its own regression tests.
- `?soak=N` runs N full bot-played runs in a real browser with the real renderer, DOM screens, leaderboard writes and
  QR codes (24 simulated frames per animation frame): 300 runs, 0 errors, see [Soak result](#soak-result).

**Works without Wi-Fi.** There is no backend. The entries live in `localStorage`; the big screen reads the
same storage and gets updates through `BroadcastChannel`, the `storage` event and a 3-second poll. A service worker
caches both pages after the first load, so a tablet in kiosk mode keeps working offline. The [browser
check](tests/browser/check.mjs) stops the server and plays a full run, a signing and the big screen.

**Reduced motion and sound.** With the system setting for reduced motion, or the staff switch, nothing shakes, flashes or
flies: the finished poster appears at once. Staff can turn the sound off. Shapes differ as well as colours (red spikes and
blue shields, a solid or an empty disc).

## Run it

```bash
npm ci --ignore-scripts      # no install scripts are needed
npm test                     # 222 unit tests (Vitest)
npm run booth                # production build served on http://127.0.0.1:4173
```

At the booth:
1. Open `http://127.0.0.1:4173/?kiosk` on the play screen (mouse or touch screen). The first tap goes fullscreen.
2. Open the staff panel (tap the top-left corner three times, or press `Ctrl+Shift+S`) and click **Open big
   screen**. Drag that window to the second screen and press F11.
3. In the staff panel, set the event name, turn sound or motion down, remove a name, call the five to the booth (the team
   photo with that line), or export the day as CSV.

Other modes: `?autoplay=0.7&name=NOVA` lets the test bot play one run (used for the demo video);
`?soak=300` runs the browser endurance test; `index.html#card=...` shows a take-home poster.

## Soak result

`?soak=300` plays 300 full runs in a row with the test bot: the real screens, the poster of every signing, saved entries
and QR codes. The driver forced a garbage collection and read the retained JS heap through the DevTools protocol every 5
seconds. Raw output of the SIGNED build: [`docs/soak-300-runs-signed-m4.json`](docs/soak-300-runs-signed-m4.json).

| Measure | SIGNED, Chrome 159, Apple M4 Max, 22 Dec 2026 | First build, Chrome 158, Linux (WSL2 on a Windows 10 laptop), 30 Nov 2026 |
|---|---|---|
| Runs completed | 300 of 300 (about 310 minutes of simulated booth play in 5 min 52 s) | 300 of 300 |
| Errors | 0 | 0 |
| Retained JS heap after GC | 12.23 MB after run 4, 12.88 MB after run 156, 12.94 MB after run 300 (max sample 13.78 MB) | 1.3 MB after run 2, 2.1 MB after run 283 (max sample 2.6 MB) |
| Render time per animation frame (24 simulated frames + 1 drawn frame) | p50 0.2 ms, p95 0.4 ms, p99 5.7 ms | p50 0.3 ms, p95 0.8 ms, p99 2.3 ms |

The SIGNED build holds more memory than the first one, but it does not grow with the number of runs. In this mode each
announcement is built and closed at once and the contract is signed without drawing, so this test does not cover the
signature pad or the big screen. The browser check below does.

## Browser check

`node tests/browser/check.mjs` drives the booth screen and the big screen side by side in a real Chrome: signed, released and
replaced, team photo, staff removal while a poster is up, the name filter, the recorded run, touch, rotation, and a full run
with the server stopped. How to start it is in the first lines of [the file](tests/browser/check.mjs).

## Architecture

```
src/core/          pure TypeScript, no DOM, 100% of the game rules, all unit-tested
  drills/*.ts      the five drills as clock-driven models: start / update(now) / pointerDown / result
  scoring.ts       score curves (0-100) per drill
  report.ts        overall rating, tier, player type, scout notes, callsign rules
  session.ts       the booth state machine (idle resets, play again, next player)
  bot.ts           a simulated player with a skill level (recorded run, soak tests, demo video)
  leaderboard.ts   bounded offline list of entries (daily, all-time, CSV export, recovery)
  roster.ts        who holds the five places
  signings.ts      what the big screen announces
  signature.ts     a hand-drawn signature in at most 132 characters
  blocklist.ts     the name filter
  recorded.ts      the recorded run behind "Watch one signing"
  share.ts         the take-home poster encoded in the URL, with a checksum
src/ui/            poster and team photo (one canvas drawing for every screen), announcements, signature pad, drills,
                   DOM screens, Web Audio synth, radar chart (SVG)
src/main.ts        game page: wiring, input, staff panel, autoplay and soak modes
src/board.ts       the big screen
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
| The whole suite in WebStorm's Vitest test runner: **98 of 98 tests passed** in 5.9 s (the suite at that commit; 222 tests today) | [`docs/webstorm-vitest.png`](docs/webstorm-vitest.png), the demo video |
| **Code > Inspect Code** over the whole project: 34 warnings, 10 weak warnings, 2 grammar errors, 76 typos, 3 style suggestions | [`docs/webstorm-inspect-code.png`](docs/webstorm-inspect-code.png), the demo video |
| **JetBrains Air** session in WebStorm: one test for an untested booth rule (two silent drills in a row abort the run), proven to fail when the rule is broken | commit 3bf74d9, video https://youtu.be/35vjUYYDWrA |
| **Junie** built the five places from a written task (19 December): `src/core/roster.ts`, its 8 tests, the first big-screen panel, the report line and the day-cap rule. In a second session (22 December) it wrote the rules for what the big screen announces: `src/core/signings.ts` and its 10 tests, in 1 min 34 s, commit 84f4bea | [`.junie/guidelines.md`](.junie/guidelines.md), [`.junie/sessions/`](.junie/sessions) (task text and Junie's full output) |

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

- All graphics are drawn at runtime on a canvas or as SVG; all sounds, also the stamp and the crowd, are synthesized with
  the Web Audio API. The two typefaces are Archivo and Courier Prime, both under the SIL Open Font License 1.1
  ([licences](src/ui/fonts)). No third-party art or sound and no team logos.
- The game stores a call sign (A-Z, 0-9, up to 8 characters), the scores and the drawn signature, on the booth device only.
  The QR link carries them in the URL fragment, which browsers never send to a server.

## License

MIT, see [LICENSE](LICENSE).
