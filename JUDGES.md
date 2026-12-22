# SIGNED: a guide for judges

Every claim below points to a file, a test or a measurement in this repository.

## Try it

1. **15 seconds:** open https://vladimirradev.github.io/scouted/ and press **Watch one signing**. A recorded run of the test
   bot plays at 7x speed, signs the contract and gets the poster. Nothing is saved.
2. **About 75 seconds:** press **GET SIGNED**, type a call sign, play the five drills, sign with the mouse or a finger. On
   an empty board the first player with a role gets a place (a total below 30 of 100 has no role yet; then play again).
   You need no second screen: the announcement also plays on the screen you are using.
3. **The big screen:** open https://vladimirradev.github.io/scouted/board.html in a second window of the same browser and play
   again. The poster comes up there at the moment you sign.
4. **The phone:** scan the QR code next to your poster.
5. **Staff:** Ctrl+Shift+S, or three taps in the top-left corner: remove a name, reduce motion, turn the sound off, call
   the five to the booth, export the day.

## The judging criteria and where the proof is

### Technological Implementation: "How thoroughly and skillfully does the project use JetBrains tools?"

| Claim | Proof |
|---|---|
| **Junie** wrote two real parts from written tasks, following committed guidelines: the five places (19 December) and the rules for what the big screen announces (22 December) | tasks and full logs in [`.junie/sessions/`](.junie/sessions), [`.junie/guidelines.md`](.junie/guidelines.md), commits 73c2a8e and 84f4bea; later corrections are separate commits |
| **WebStorm** holds the shared settings and run configurations; its Vitest runner and Code > Inspect Code ran on the first version (1 December), and every real finding was fixed | [`.idea/`](.idea), [`.run/`](.run), [`docs/webstorm-vitest.png`](docs/webstorm-vitest.png), [`docs/webstorm-inspect-code.png`](docs/webstorm-inspect-code.png), commit 1e1b90a |
| **JetBrains Air** wrote a test for an untested booth rule and proved that it catches the bug | commit 3bf74d9, video https://youtu.be/35vjUYYDWrA |
| "A working, non-trivial implementation": the rules are pure TypeScript with 222 tests, including 500 booth runs in a row; a check drives both screens in a real Chrome | `npm test`, [`tests/`](tests), [`tests/browser/check.mjs`](tests/browser/check.mjs) |

### Design

| Claim | Proof |
|---|---|
| One idea in every screen: paper, ink and a rubber stamp on a desk, drawn by one poster function for the big screen, the booth and the phone | [`src/ui/poster.ts`](src/ui/poster.ts), the pictures in the [README](README.md) |
| Understood in two seconds: one button, one input, one sentence per drill | [`src/ui/text.ts`](src/ui/text.ts), "Watch one signing" |
| Options for more people: reduced motion, sound off, shapes that differ as well as colours, "Sign it for me" instead of drawing, keys for the name and the signature (the drills need a mouse or a finger) | [`src/ui/settings.ts`](src/ui/settings.ts), [`tests/audio.test.ts`](tests/audio.test.ts) |

### Potential Impact

| Claim | Proof |
|---|---|
| Every signing gives the whole queue something to watch, and a reason to come back: a place can be lost | [`src/core/signings.ts`](src/core/signings.ts) and [its tests](tests/signings.test.ts) |
| Careful with names on a public screen: a filter, and a staff button that takes a name off both screens and blocks it for the day | [`tests/blocklist.test.ts`](tests/blocklist.test.ts), README "Names on a public screen" |
| Survives an event day without staff: idle resets, recovery from a broken save, 300 bot runs in Chrome with 0 errors and stable memory (without the signature pad and the big screen; the browser check covers those) | [`docs/soak-300-runs-signed-m4.json`](docs/soak-300-runs-signed-m4.json), README "Soak result" |
| Works without Wi-Fi after the first load | [`public/sw.js`](public/sw.js), and the browser check, which stops the server and plays a full run |

### Quality of the Idea: "does the project differ from existing concepts?"

Aim tests with a score are a known concept. SIGNED uses one as a **try-out for a team**: five places, one per role, a contract
signed by hand, a public announcement, a release when somebody better comes, and a team photo of five strangers. A fan who is
not number one can still be the best sniper of the day.

### Presentation

- The demo video (2:02, https://youtu.be/s4bzi8w1tD4) goes from the typed name to the signature, the big screen and the phone, in short
  cuts of one real run; a line on the screen says that a test bot plays.
- README with pictures and a GIF, this guide, and [AI_SHOWCASE.md](AI_SHOWCASE.md) for the bonus prize.

## What is not proven

- No real fans have played SIGNED at an event yet. The test bot and the endurance runs stand in for them.
- WebStorm and Air were used for the first version. The signing itself was written with Junie (the announcement rules) and
  Claude Code (everything else).
- The name filter knows common insults in several languages, not all of them. That is why staff can remove a name.
- The game uses no Cloud9 or GRID data and no Cloud9 logo.
