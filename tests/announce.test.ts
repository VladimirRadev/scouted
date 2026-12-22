import { describe, expect, it } from 'vitest';
import type { Entry } from '../src/core/leaderboard';
import { withoutGone, type Scene } from '../src/ui/announce';

const entry = (id: string): Entry => ({
  id,
  callsign: id.toUpperCase(),
  overall: 50,
  attrs: { reaction: 50, flick: 50, tracking: 50, decision: 50, awareness: 50 },
  archetype: 'sniper',
  at: 1,
  day: '2026-11-30',
});
const signed = (id: string, released: string | null): Scene => ({ type: 'signed', entry: entry(id), released: released ? entry(released) : null, ms: 1 });
const five = { entry: entry('a'), sniper: entry('b'), anchor: entry('c'), clutch: entry('d'), shotcaller: entry('e') };

describe('staff removes a name while announcements are running or waiting', () => {
  it('drops the signing of a removed fan', () => {
    expect(withoutGone([signed('nova', null), signed('mira', null)], new Set(['nova']))).toEqual([signed('mira', null)]);
  });

  it('still announces the new player when only the released fan was removed, without that name', () => {
    expect(withoutGone([signed('nova', 'badname')], new Set(['badname']))).toEqual([signed('nova', null)]);
  });

  it('drops a team photo with a removed fan in it', () => {
    expect(withoutGone([{ type: 'team', five, call: false, ms: 1 }], new Set(['c']))).toEqual([]);
  });

  it('keeps the same scene object when nothing on it was removed, so a running scene goes on', () => {
    const scenes: Scene[] = [signed('nova', 'mira'), { type: 'team', five, call: false, ms: 1 }];
    const kept = withoutGone(scenes, new Set(['someone']));
    expect(kept[0]).toBe(scenes[0]);
    expect(kept[1]).toBe(scenes[1]);
  });
});
