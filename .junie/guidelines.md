# Guidelines for Junie in SIGNED (called SCOUTED until 22 December 2026)

SIGNED is a 60-second esports try-out for an event booth: win one of five places, sign, appear on the big screen (Vite + TypeScript, no framework, no backend).

## Layout
- `src/core/` is pure TypeScript: no DOM, no `Date.now()`, no `Math.random()` inside game rules. Time is passed in
  as an argument so tests can replay a drill frame by frame. Every rule in `src/core/` has a Vitest test in `tests/`.
- `src/ui/` holds the canvas renderer, the DOM screens (`screens.ts`), the Web Audio synth and `style.css`.
- `src/main.ts` wires the game page; `src/board.ts` is the big screen (`board.html`).
- The leaderboard lives in `localStorage` only; the monitor gets updates by BroadcastChannel, the storage event and a
  3-second poll. Never add a network call: the booth must work without Wi-Fi.

## Rules
- Keep the change small: reuse existing helpers (`compareEntries`, `ARCHETYPES`, `ATTR_LABELS`, `esc`, `radarSvg`)
  instead of writing new ones. No new dependencies.
- Escape every player-provided string (callsigns) with `esc()` before it goes into HTML.
- All names, art and sounds stay original: nothing from Riot or Valve games, no Cloud9 logo files.
- Before you finish, run `npm test` and `npx tsc --noEmit`; both must pass.
- Do not delete files, do not edit `.idea/`, `.run/`, `package.json` or `package-lock.json`, and do not run git
  commands that change history or the index (the developer reviews the diff in WebStorm and commits it).
