Write the rules that decide what the big screen announces in SIGNED (the game that used to be called SCOUTED).
Read .junie/guidelines.md first.

Why: the booth has five places, one per role. When a fan takes a place, the big screen stops everything and shows a
full-screen poster ("SIGNED: NOVA, SNIPER"). When a better fan takes a place that somebody holds, the screen first says
"MIRA IS RELEASED". When all five places are taken, it shows the five as one team photo. Staff can remove an entry at
any time (a rude name), and that must never look like a signing or a release.

Create one new pure module `src/core/signings.ts` (no DOM, no Date.now(), no Math.random()). Reuse `startingFive`,
`ROLE_DRILL` and `RoleId` from `src/core/roster.ts` and `Entry` from `src/core/leaderboard.ts`; do not copy their logic.

1. `export const SIGN_WAIT_MS = 30_000;`
2. `export function visibleEntries(today: readonly Entry[], now: number): Entry[]`
   An entry whose `sig` is `undefined` belongs to a fan who is still holding the pen. It stays off the big screen until
   the signature arrives, or until SIGN_WAIT_MS have passed since `entry.at` (the booth crashed, or the entry was saved
   by the older version of the game). `sig === ''` counts as arrived. Keep the order of the input.
3. `export interface Seen { ids: ReadonlySet<string>; five: Record<RoleId, Entry | null> }` and
   `export function look(entries: readonly Entry[]): Seen` (the ids of all entries and their starting five).
4. ```
   export type News =
     | { type: 'signed'; role: RoleId; entry: Entry; released: Entry | null }
     | { type: 'team'; five: Record<RoleId, Entry> };
   export function newsBetween(before: Seen, entries: readonly Entry[]): News[]
   ```
   `entries` are the visible entries now, `before` is what the screen showed last. Rules:
   - A `signed` item for every role whose holder is an entry that was not in `before.ids`. A fan who moves up because
     staff removed the holder was already on the board, so that is no news.
   - `released` is the entry that held the role in `before`, when it is still among `entries`. When staff removed it, or
     the place was open, it is null.
   - Several signings at once are ordered by `entry.at`, oldest first.
   - One `team` item at the end when all five places are taken now, at least one place was open in `before`, and there
     is at least one `signed` item in this call. So it comes once, with the signing that completes the team.
5. Tests in `tests/signings.test.ts` (Vitest, same style as `tests/roster.test.ts`): a first signing into an open
   place; released and replaced; a fan who does not take a place gives no news; removed by staff gives no news, both when
   somebody moves up and when the place becomes open; a holder removed by staff at the same moment as a new signing is
   not "released"; the full team, once and not again when a member is replaced later; two signings at once; the
   waiting signature (hidden, then shown after the signature, and shown after SIGN_WAIT_MS).

Do not change any other file. Run `npm test` and `npx tsc --noEmit` at the end. `npx tsc --noEmit` reports one known error in
`src/main.ts` (missing `signed` and `sig`) that is not yours; leave it alone.
