# SCOUTED: a guide for judges

Every claim below points to a file, a test or a measurement in this repository.

## Try it in two minutes

1. Open https://vladimirradev.github.io/scouted/ on a laptop (or a phone). Tap the screen, type a callsign, play the
   five drills (about 60 seconds), and read your scouting report.
2. Open https://vladimirradev.github.io/scouted/board.html in a second tab or window: this is the booth monitor. It
   updates within a moment of each finished run, with no server and no network.
3. Scan the QR code on the report with a phone: the same card opens there; the card travels inside the link itself.
4. No time to play? `https://vladimirradev.github.io/scouted/?autoplay=0.8&name=NOVA` lets a bot play one full run.
5. Staff panel: press Ctrl+Shift+S on the game screen (event name, sound, CSV export, remove an entry).

## The judging criteria and where the proof is

### Technological implementation (JetBrains tools)

| Claim | Proof |
|---|---|
| WebStorm is the project's IDE: shared settings, run configurations, its Vitest runner, a full Code > Inspect Code pass with every real finding fixed | [`.idea/`](.idea), [`.run/`](.run), [`docs/webstorm-vitest.png`](docs/webstorm-vitest.png), [`docs/webstorm-inspect-code.png`](docs/webstorm-inspect-code.png), commit "Fix WebStorm Inspect Code findings" |
| JetBrains Air wrote a test for an untested booth rule and proved it catches the bug | commit 3bf74d9, video https://youtu.be/35vjUYYDWrA, [AI_SHOWCASE.md](AI_SHOWCASE.md) |
| Junie built the Starting Five feature from a written task, following committed project guidelines | [`.junie/guidelines.md`](.junie/guidelines.md), [`.junie/sessions/`](.junie/sessions), commit "Draft today's starting five at the booth" |
| A non-trivial, tested build: all game rules are pure TypeScript with 114 unit tests, including a 500-run state-machine soak | `npm test`; [`tests/`](tests) |
| The game rules take time as an input, so tests replay drills frame by frame and the browser soak runs the real game 24x faster than real time | [`src/core/drills/`](src/core/drills), `?soak=300` |

Category 3 recommends Rider for game development. SCOUTED is a TypeScript web game, and WebStorm is the JetBrains IDE
built for TypeScript, so WebStorm was the right fit.

### Design

| Claim | Proof |
|---|---|
| Understood in two seconds: one input everywhere (point and click or tap), one sentence per drill | [`src/ui/text.ts`](src/ui/text.ts), the GIF in the [README](README.md) |
| A complete loop: attract screen, callsign, five drills, report, take-home card, back to attract | [`src/core/session.ts`](src/core/session.ts) and its tests |
| Feedback on every action: particles, screen shake, synthesized sound, a fanfare, a "NEW #1" banner and a "DRAFTED" banner on the monitor | [`src/ui/`](src/ui), [`src/board.ts`](src/board.ts) |
| Readable on 720p to 1080p monitors and on phones | the monitor checked by screenshots at 1280x720, 1600x900 and 1920x1080; the take-home card at phone size in the README |

### Potential impact (booth fit)

| Claim | Proof |
|---|---|
| Keeps the line moving: one run is about 60 seconds; the report resets itself after 25 s | README "Why a combine" |
| Runs a whole event day without staff: idle resets, a run with no input aborts back to attract, recovery from a corrupted leaderboard copy | README "Built for repeated booth use", [`tests/session.test.ts`](tests/session.test.ts), [`tests/leaderboard.test.ts`](tests/leaderboard.test.ts) |
| Stays responsive under sustained use: 300 bot-played runs in Chrome with 0 errors, retained heap stays near 2 MB | README "Soak result" (two machines) |
| Works without Wi-Fi: the leaderboard is local, the monitor syncs by BroadcastChannel, a service worker caches the game | [`public/sw.js`](public/sw.js), [`src/core/leaderboard.ts`](src/core/leaderboard.ts) |
| A reason to return: daily board, all-time best, and five role slots a fan can realistically take | [`src/core/roster.ts`](src/core/roster.ts) |

### Quality of the idea

A combine is a known format. SCOUTED adds two twists that come from how pro teams actually work:
- **The scouting report.** Every fan gets a pro-style report: overall rating, player type, radar of five attributes and
  two scout notes with their real numbers ("Standout aim: 18 flicks in 10 s at 100% accuracy").
- **Today's Starting Five.** The monitor drafts a roster: the best fan of the day in each of the five roles, judged on
  the drill that defines the role. A fan who will never be #1 overall can still be drafted, and the report says exactly
  how many points the fan needs ("SNIPER SLOT: NOVA · FLICK 88 · +4 TO TAKE IT").

### Presentation

- Demo video under 3 minutes (2:45): https://youtu.be/JjeNpiqOc7c
- README with a gameplay GIF and screenshots; this guide; [AI_SHOWCASE.md](AI_SHOWCASE.md) for the bonus prize.

## What is not proven

- No real fans have played SCOUTED at an event yet; the bot player and the soak tests stand in for them.
- The game uses no Cloud9 or GRID data and no Cloud9 logos: all names, art and sounds are original.
