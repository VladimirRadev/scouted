# How SIGNED was built with WebStorm, JetBrains Air, Junie and an AI coding agent

The game was called SCOUTED until 22 December 2026. The older chapters below keep that name.

Bonus prize entry "Best AI-Powered Workflow Story" for the Cloud9 x JetBrains "Sky's The Limit" hackathon 2026.

## The setup

- One developer (Vladimir Radev), one AI coding agent (Claude Code, model Claude Opus) working in the terminal, and
  **WebStorm 2026.3** as the IDE, licensed with the hackathon's All Products Pack code.
- The rules the developer gave the agent: tests before logic, small commits, no third-party art or sound, nothing
  that costs money, and every claim backed by a measurement.
- Division of work: the agent wrote the code test-first; WebStorm held the project configuration, ran the test suite
  and the build, and inspected the whole code base; the developer decided what to fix.
- Late in the project, one task ran through **JetBrains Air inside WebStorm** (see "What JetBrains Air did" below), with
  a 50-second video of that session: https://youtu.be/35vjUYYDWrA
- On 19 December 2026 the biggest new feature, **Today's Starting Five**, was built by **Junie** (JetBrains' coding
  agent, CLI 26.12.2, signed in with the developer's JetBrains account and the hackathon's AI Ultimate licence) from a
  written task, following project guidelines committed in `.junie/guidelines.md` (see "What Junie did" below).

## What WebStorm did

1. **Project setup that travels with the repository.** `.idea/` is committed without the personal workspace files:
   `dist/` and the local code graph are excluded from indexing, `public/` is a resource root (so `./icon.svg` and
   `./manifest.webmanifest` resolve inside the HTML pages) and a project dictionary knows the game's words (callsign,
   shotcaller). A judge who opens the folder in WebStorm gets the same setup.
2. **Shared run configurations** in `.run/`: "All tests (Vitest)", "npm build", "npm booth", "npm dev",
   "npm typecheck". The booth build and the local server run from the IDE's Run window.
3. **The Vitest runner.** All 98 tests (score curves, the five drills, the report, the booth state machine with 500
   back-to-back runs, the leaderboard, the share code) run in WebStorm's test runner: 98 of 98 passed in 5.9 s
   ([screenshot](docs/webstorm-vitest.png)).
4. **Code > Inspect Code over the whole project** found 34 warnings, 10 weak warnings, 2 grammar errors, 76 typos and
   3 style suggestions ([screenshot](docs/webstorm-inspect-code.png)). Sorting them was the useful part:
   - **Real, fixed:** the service worker stored responses for offline use without waiting for the write, so the
     browser could stop the worker before the copy was saved; it now uses `event.waitUntil(cache.put(...))`. The
     leaderboard loader threw an exception only to catch it two lines later; it is now plain control flow with the
     same recovery for a corrupted copy. A dead CSS rule, an unused test helper, a field that should be `readonly`
     and a redundant initializer were removed. Two grammar slips in the README and a code comment were fixed.
   - **Kept on purpose:** `Math.round(...) + 0` in the score curve looks pointless, but it turns `-0` into `0`; it is
     marked with a `noinspection` comment that says why.
   - **Not defects:** fonts set through `var(--display)` (the custom property ends in a generic family), CSS classes
     that TypeScript adds through template strings, service-worker globals the IDE does not type in a plain `.js`
     file, and British spellings. The game's own words went into the project dictionary instead of being "fixed".
   All of it is one commit, "Fix WebStorm Inspect Code findings", checked again by the 98 tests and `tsc --noEmit`.

The first demo video (https://youtu.be/JZEvHXnw86g) shows these steps in the IDE: the project and its run configurations, the build, the Vitest run and
the inspection results.

## What JetBrains Air did

In WebStorm, **New Session** (JetBrains Air) opened an agent session inside the IDE, with the Claude agent installed on
this machine running in it. It got one task, typed into the Air session:

> In tests/session.test.ts, add one test for an untested booth rule in src/core/session.ts: quietDrillsLimit (2). A
> player who sits out exactly one drill (no input) but plays the drills around it must still finish the run, because
> the quiet counter resets after an active drill; two silent drills in a row must abort the run back to attract with no
> score. Use the helpers already in the test file. Do not change src/. Do not commit.

The rule was real and untested: no test exercised the counter of drills without input or its reset. In 3 min 52 s the
agent:
- gave the test helper `playRun` an optional list of drills during which the bot sends no input (existing calls are
  unchanged), and added the test "one silent drill is forgiven, two silent drills in a row abort the run" with three
  cases: Flick silent (the run finishes), Flick and Shoot / Hold silent with Tracking played between them (the run
  finishes), Flick and Tracking silent back to back (the booth returns to attract, one `aborted` event, no score, and
  exactly three drill ends, which shows that this rule fired and not the separate 20-second idle rule);
- said which case it added on its own and why: with only one silent drill the counter reaches 1 whether or not it
  resets, so two silent drills separated by a played one is the smallest case that fails when the reset is missing;
- proved it on a throwaway copy outside the repository: with the reset removed from `src/core/session.ts`, the new
  test failed with `expected 'attract' to be 'results'`;
- ran the session test file (13 of 13 passed) and `tsc --noEmit`.

The change was then reviewed in WebStorm's diff viewer, the whole suite ran in the IDE's Vitest runner (**99 of 99
passed**), and it was committed as **3bf74d9** ("Test the quiet-drills rule in the booth session"). The video of the
session: https://youtu.be/35vjUYYDWrA

## What Junie did

**Why Junie for this feature.** The feature touches every layer at once: a new pure rule module, the leaderboard's
storage cap, the results screen and the monitor page. That is the kind of task where an agent must read the existing
conventions first, so it was the right test for Junie.

**The guidelines.** Before the run, `.junie/guidelines.md` was committed. It tells Junie how the project is built:
game rules stay pure TypeScript with no clock and no randomness inside them, every rule gets a Vitest test, the booth
must work without a network, every callsign is escaped before it goes into HTML, reuse the existing helpers, add no
dependency, delete no file and change no git history.

**The task.** The full text is in [`.junie/sessions/2026-12-19-starting-five.task.md`](.junie/sessions/2026-12-19-starting-five.task.md).
In short: give each of the five player roles a slot held by the day's best fan in that role's drill; show on the report
whether the fan was drafted or how many points the fan needs; add a "TODAY'S STARTING FIVE" panel and a "DRAFTED AS"
banner to the monitor; keep it on one 1920x1080 screen.

**What Junie did in 4 min 35 s** (16:30:30 to 16:35:05 Sofia time; its full output is in
[`.junie/sessions/2026-12-19-starting-five.log`](.junie/sessions/2026-12-19-starting-five.log)):
1. Read the guidelines, the README, the report module, the game page and the screens before editing anything.
2. Wrote `src/core/roster.ts` (role of an entry, the five slot holders, the draft status with the points gap) and
   **exported the existing role table from `report.ts` instead of copying it**, as the guidelines asked. It also
   replaced a duplicate copy of the drill order in `report.ts` with the shared constant.
3. Wrote 8 roster tests (role mapping, Franchise and Undiscovered players, the pick by role attribute and not by
   overall rating, the tie break, an empty day, drafted and not drafted with the exact gap) and 3 screen tests,
   including one that checks a callsign like `<ACE>` is escaped on the report.
4. Added the panel and the banner to the monitor, with the "NEW #1" banner keeping priority when both happen at once,
   and checked the populated monitor in a headless Chrome at 1920x1080.
5. **Found a problem the task did not mention:** the leaderboard keeps at most 200 entries per day, ordered by overall
   rating. A fan with a low overall rating but the day's best Flick could be cut from storage and lose the Sniper
   slot. Junie changed the trim so slot holders are kept, and wrote a regression test for it.
6. Ran `npm test` (111 of 111 passed) and `npx tsc --noEmit` (no errors), and left the change uncommitted for review.

**What the review changed.** The Claude Code agent read Junie's whole diff, re-ran the tests and the type check, and
committed it unchanged ("Draft today's starting five at the
booth"). Screenshots at three monitor sizes then showed that Junie's layout fitted 1920x1080 (the size it was asked
for) but cut the latest scout's radar at 1600x900 and squeezed it at 1280x720. That was fixed in a separate commit
("Fit the starting five on 720p-1080p monitors"): the radar now sits beside the name and fills the panel.
A second review then found two edge cases Junie's tests did not cover, both fixed with a regression check: when staff
removed a slot holder, the monitor announced the promoted player as "DRAFTED" although nobody had played, and a fan
tied with a holder at the maximum drill score of 100 was told to score 101. The report now says "SLOT MAXED OUT" there. A
third review (Claude Code's /code-review) found two more, each fixed test first: when the daily cap of 200 entries
kept a lower-rated slot holder, the fan who had just played was dropped and their card said "#201 TODAY" (the rank is
now taken before the trim), and a slot holder ranked below 30th could not be removed from the staff panel (the panel
now also lists every current slot holder).

## Junie's second session: what the big screen says

On 22 December the game became SIGNED: a fan who wins a place signs a contract, and the big screen announces it. The part that
must never be wrong is the decision **what** to announce. A staff removal that looks like a signing, or a rude name that
is "released" in huge letters, would be worse than no announcement. So this part got a written task and went to Junie.

**The task** ([full text](.junie/sessions/2026-12-22-signing-news.task.md)): one pure module, no clock and no randomness inside.
Say who signed, who was released, when the team is complete; stay silent when staff removes somebody; hide a fan who is
still holding the pen, but not longer than 30 seconds. The task also lists the cases to test.

**What Junie did in 1 min 34 s** (18:11:49 to 18:13:23 Sofia time, [full output](.junie/sessions/2026-12-22-signing-news.log)):
it wrote `src/core/signings.ts` (40 lines) on top of its own `roster.ts` from the first session, and 10 tests in
`tests/signings.test.ts`, and ran the suite: 187 of 187 passed. It added one test that the task did not ask for: a team
that is complete without a new signing gives no news.

**What the review changed:** nothing in Junie's module. The code went in as Junie wrote it (commit 84f4bea). It was then checked
from the outside, in Chrome with the booth screen and the big screen side by side (`tests/browser/check.mjs`). An independent
AI reviewer then read the whole change and found 14 defects in the code **around** it, for example: when staff removed the
released fan, the new player's poster disappeared too; three taps for the staff panel started the game; and one in ten guest
names was refused by our own name filter on the phone page. All are fixed, most of them with a test,
except one rare case: a run finished before midnight and signed after it is not announced.

**Who wrote what:** Junie wrote the five places and these announcement rules. Claude Code wrote the poster, the signature, the
name filter, the screens and the big-screen page around them. The commits are separate, so the history shows it.

## What the AI agent did well

1. **Turned the judging text into a test plan.** The Category 3 page asks for "a complete playable loop" and
   "resetting cleanly between players and remaining responsive during sustained use". The agent made the booth flow
   one pure state machine and wrote a test for each sentence: every exit path, the idle timeouts, and 500
   back-to-back runs.
2. **Made time an input.** Every drill takes `now` as an argument. That one design choice let the tests replay a drill
   frame by frame, let a bot player play the real game, and let the browser run the game 24 times faster than real
   time for a soak test.
3. **Found a bug a human would only meet at the booth.** The 500-run test froze on run 5 in the "Shoot / Hold" drill.
   The agent traced it to floating point: `(start + 10000) - start` is `9999.999999999998` for some start times, so
   `done()` never became true. It searched for start times that reproduce it (8216.666... ms for the 10 s drill,
   216.666... ms for the 8 s drill), wrote regression tests with exactly those values, showed that they fail on the
   old code and pass on the fix, and committed the fix on its own ("Fix timed drills that could never end").
4. **Checked its own UI with screenshots.** The agent drove a Chrome tab over the DevTools protocol, let the bot play
   at desktop (1600x900) and phone (390x844) sizes, looked at contact sheets of the frames, and fixed what it saw:
   reaction text overflowing on phones, the HUD title colliding with the stats line, clipped radar labels.
5. **Used a second AI as an independent reviewer.** A separate reviewer agent read the code cold and found ten real
   defects, among them: a leaderboard copy that parses as JSON but has bad contents would freeze the booth; phone taps
   landed about 45 px off because the canvas used `100vh`; and the service worker served `index.html` cache-first
   under a fixed cache name, so a new deployment would never reach a kiosk. Each logic fix got a failing test first.
6. **Measured instead of claiming.** The browser soak (`?soak=300`) ran 300 full runs in Chrome with 0 errors; the
   retained JS heap after forced garbage collection went from 1.3 MB (run 2) to 2.1 MB (run 283), see the README.

## Numbers

- More than 45 commits, 222 unit tests, a 500-run state-machine soak test and a 300-run browser soak on two machines.
- One WebStorm inspection pass: 7 files changed, every real finding fixed in one commit.
- One JetBrains Air session: one new test for an untested booth rule, proven to catch the bug it guards against.
- Junie, first session: one complete feature (a new module, 12 new tests, two screens, one storage rule) in 4 min 35 s.
- Junie, second session: one module and 10 tests in 1 min 34 s, committed unchanged.
