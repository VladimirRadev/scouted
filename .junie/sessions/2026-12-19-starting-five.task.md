Add a "Today's Starting Five" booth draft to SCOUTED. Read .junie/guidelines.md first.

Why: every fan's scouting report already gives a player type. Today only the single best overall score gets a moment
on the monitor. A pro team scouts players to draft a roster, so the booth should draft one: the best fan of the day in
each of the five roles. Five fans hold a slot at any time, and every fan learns how far they are from their slot.

1. New pure module `src/core/roster.ts` (no DOM):
   - The five roles are the archetypes `entry`, `sniper`, `anchor`, `clutch`, `shotcaller`. Each role is tied to the
     drill that defines it: entry=reaction, sniper=flick, anchor=tracking, clutch=decision, shotcaller=awareness.
     Export that mapping from `src/core/report.ts` (it already exists there as `BY_BEST`; export it and derive the
     reverse map from it, do not duplicate it).
   - `roleOf(e: Entry): RoleId | null`: the entry's archetype when it is one of the five roles; a `franchise` entry
     takes the role of its best attribute (ties resolved in `DRILL_ORDER` order, like `archetypeFor` does);
     `undiscovered` has no role (null).
   - `startingFive(entries: readonly Entry[]): Record<RoleId, Entry | null>`: for each role, among the entries whose
     `roleOf` is that role, the one with the highest score in the role's attribute; ties broken by `compareEntries`.
   - `draftStatus(entries: readonly Entry[], e: Entry)`: `null` when `roleOf(e)` is null, else
     `{ role, holder, drafted, gap }` where `holder` is the slot holder after `e` was added, `drafted` is
     `holder.id === e.id`, and `gap` is how many attribute points `e` needs to take the slot outright
     (`holder score - e score + 1`, 0 when drafted).
   - Tests in `tests/roster.test.ts`: role mapping, franchise and undiscovered, the pick by role attribute (not by
     overall), the tie break, an empty day, draftStatus drafted and not drafted with the right gap.
2. Results screen (`src/main.ts` `finish()` and `cardHtml()` in `src/ui/screens.ts`): after the entry is saved,
   compute `draftStatus(board.today(day), entry)` and pass it in `CardData` as an optional `draft` field. Under the
   rank line show either `DRAFTED · TODAY'S STARTING <ROLE TITLE>` (gold, like the NEW #1 badge) or
   `<ROLE TITLE> SLOT: <HOLDER CALLSIGN> · <ATTR LABEL> <score> · +<gap> TO TAKE IT`. Nothing when there is no role.
   The take-home share card does not need it.
3. Monitor (`src/board.ts` + `src/ui/style.css`): a "TODAY'S STARTING FIVE" panel at the top of the right-hand
   column (above LATEST SCOUT): five rows, each with the role title, the holder's callsign (or `OPEN SLOT`) and the
   attribute label with the holder's score. When a slot changes holder after the first render, show a banner
   `<CALLSIGN> DRAFTED AS <ROLE TITLE>` using the existing `.banner` style (the NEW #1 banner keeps priority if both
   happen in the same update). It must still fit a 1920x1080 monitor without scrolling; shrink the radar in the
   LATEST SCOUT panel if needed.
4. README: one short subsection under "Why a combine" that explains the starting five in 3-4 sentences.

Keep the existing tests green and run `npm test` and `npx tsc --noEmit` at the end.
