import { describe, expect, it } from 'vitest';
import type { Entry } from '../src/core/leaderboard';
import { draftStatus, ROLE_DRILL, roleOf, staffList, startingFive } from '../src/core/roster';

function entry(id: string, extra: Partial<Entry> = {}): Entry {
  return {
    id,
    callsign: id.toUpperCase(),
    overall: 50,
    attrs: { reaction: 50, flick: 50, tracking: 50, decision: 50, awareness: 50 },
    archetype: 'entry',
    at: 1,
    day: '2026-11-30',
    ...extra,
  };
}

describe('starting five', () => {
  it('maps each role to its defining drill and respects the entry archetype', () => {
    expect(ROLE_DRILL).toEqual({ entry: 'reaction', sniper: 'flick', anchor: 'tracking', clutch: 'decision', shotcaller: 'awareness' });
    for (const role of Object.keys(ROLE_DRILL) as (keyof typeof ROLE_DRILL)[]) {
      expect(roleOf(entry(role, { archetype: role }))).toBe(role);
    }
  });

  it('assigns franchise players by their best attribute, resolving ties in drill order', () => {
    const attrs = { reaction: 70, flick: 80, tracking: 90, decision: 90, awareness: 80 };
    expect(roleOf(entry('franchise', { archetype: 'franchise', attrs }))).toBe('anchor');
    expect(roleOf(entry('tied', { archetype: 'franchise' }))).toBe('entry');
    expect(roleOf(entry('unknown', { archetype: 'undiscovered' }))).toBeNull();
  });

  it('starts with five open slots', () => {
    expect(startingFive([])).toEqual({ entry: null, sniper: null, anchor: null, clutch: null, shotcaller: null });
  });

  it('chooses by the role attribute rather than overall, independently for each role', () => {
    const highOverall = entry('overall', { overall: 90, attrs: { reaction: 70, flick: 95, tracking: 95, decision: 95, awareness: 95 } });
    const highReaction = entry('reaction', { overall: 50, attrs: { reaction: 90, flick: 40, tracking: 40, decision: 40, awareness: 40 } });
    const sniper = entry('sniper', { archetype: 'sniper', attrs: { reaction: 99, flick: 80, tracking: 30, decision: 30, awareness: 30 } });
    expect(startingFive([highOverall, highReaction, sniper])).toEqual({ entry: highReaction, sniper, anchor: null, clutch: null, shotcaller: null });
  });

  it('fills all five roles using their defining attributes', () => {
    const roles = Object.keys(ROLE_DRILL) as (keyof typeof ROLE_DRILL)[];
    const entries = roles.flatMap((role) => [
      entry(`${role}-low`, { archetype: role, attrs: { reaction: 10, flick: 10, tracking: 10, decision: 10, awareness: 10 } }),
      entry(`${role}-high`, { archetype: role, attrs: { reaction: 10, flick: 10, tracking: 10, decision: 10, awareness: 10, [ROLE_DRILL[role]]: 90 } }),
    ]);
    const roster = startingFive(entries);
    for (const role of roles) expect(roster[role]?.id).toBe(`${role}-high`);
  });

  it('breaks equal role scores using compareEntries, including the earlier timestamp', () => {
    const earlier = entry('earlier', { overall: 75, at: 1 });
    const later = entry('later', { overall: 75, at: 2 });
    const lower = entry('lower', { overall: 70, at: 0 });
    expect(startingFive([later, lower, earlier]).entry).toBe(earlier);
    const higherTotal = entry('total', { overall: 75, at: 3, attrs: { ...earlier.attrs, flick: 51 } });
    expect(startingFive([earlier, higherTotal]).entry).toBe(higherTotal);
  });

  it('reports the drafted player, including a player absent from the existing entries', () => {
    const e = entry('new');
    expect(draftStatus([], e)).toEqual({ role: 'entry', holder: e, drafted: true, gap: 0 });
    expect(draftStatus([e], e)).toEqual({ role: 'entry', holder: e, drafted: true, gap: 0 });
  });

  it('reports the points required to take a slot outright, including on a tie', () => {
    const holder = entry('holder', { overall: 70, attrs: { reaction: 80, flick: 50, tracking: 50, decision: 50, awareness: 50 } });
    const challenger = entry('challenger', { attrs: { reaction: 75, flick: 50, tracking: 50, decision: 50, awareness: 50 } });
    expect(draftStatus([holder], challenger)).toEqual({ role: 'entry', holder, drafted: false, gap: 6 });
    expect(draftStatus([holder], { ...challenger, attrs: { ...challenger.attrs, reaction: 80 } })?.gap).toBe(1);
    expect(draftStatus([holder], entry('unknown', { archetype: 'undiscovered' }))).toBeNull();
  });

  it('lists every slot holder for staff removal, even below the top of the day', () => {
    const today = Array.from({ length: 40 }, (_, i) => entry(`p${i}`, { overall: 90 - i }));
    today[39] = entry('low', { overall: 10, archetype: 'sniper', attrs: { reaction: 5, flick: 100, tracking: 5, decision: 5, awareness: 5 } });
    const list = staffList(today, 30);
    expect(list).toHaveLength(31);
    expect(list[30]).toEqual({ entry: today[39], rank: 40 });
    expect(list.slice(0, 30).map((x) => x.rank)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  });
});
