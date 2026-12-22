import { describe, expect, it } from 'vitest';
import type { Entry } from '../src/core/leaderboard';
import { look, newsBetween, SIGN_WAIT_MS, visibleEntries } from '../src/core/signings';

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

describe('visible entries', () => {
  it('waits for a signature or the timeout, preserving order and accepting an empty signature', () => {
    expect(SIGN_WAIT_MS).toBe(30_000);
    const waiting = entry('waiting', { at: 100 });
    const empty = entry('empty', { at: 200, sig: '' });
    const signed = entry('signed', { at: 300, sig: 'ink' });
    const today = [waiting, empty, signed];
    expect(visibleEntries(today, 100 + SIGN_WAIT_MS - 1)).toEqual([empty, signed]);
    const finished = { ...waiting, sig: 'ink' };
    expect(visibleEntries([finished, empty, signed], 101)).toEqual([finished, empty, signed]);
    expect(visibleEntries(today, 100 + SIGN_WAIT_MS)).toEqual(today);
    expect(today).toEqual([waiting, empty, signed]);
  });

  it('only announces a waiting holder after a signature arrives or the timeout expires', () => {
    const waiting = entry('waiting', { at: 100 });
    const hidden = visibleEntries([waiting], 101);
    expect(newsBetween(look([]), hidden)).toEqual([]);
    const finished = { ...waiting, sig: '' };
    expect(newsBetween(look(hidden), visibleEntries([finished], 102))).toEqual([
      { type: 'signed', role: 'entry', entry: finished, released: null },
    ]);
    expect(newsBetween(look(hidden), visibleEntries([waiting], 100 + SIGN_WAIT_MS))).toEqual([
      { type: 'signed', role: 'entry', entry: waiting, released: null },
    ]);
  });
});

describe('signing news', () => {
  it('captures all visible ids and announces the first holder of an open place', () => {
    const nova = entry('nova', { archetype: 'sniper' });
    const before = look([]);
    expect(before.ids.size).toBe(0);
    expect(look([nova]).ids).toEqual(new Set(['nova']));
    expect(look([nova]).five).toEqual({ entry: null, sniper: nova, anchor: null, clutch: null, shotcaller: null });
    expect(newsBetween(before, [nova])).toEqual([{ type: 'signed', role: 'sniper', entry: nova, released: null }]);
  });

  it('releases the previous holder when a better new fan replaces them', () => {
    const mira = entry('mira');
    const nova = entry('nova', { attrs: { ...mira.attrs, reaction: 80 } });
    expect(newsBetween(look([mira]), [mira, nova])).toEqual([
      { type: 'signed', role: 'entry', entry: nova, released: mira },
    ]);
  });

  it('does not announce a new fan who does not take a place', () => {
    const holder = entry('holder', { attrs: { reaction: 80, flick: 50, tracking: 50, decision: 50, awareness: 50 } });
    const fan = entry('fan');
    expect(newsBetween(look([holder]), [holder, fan])).toEqual([]);
  });

  it('does not announce staff removals, whether a known fan moves up or the place opens', () => {
    const holder = entry('holder', { attrs: { reaction: 80, flick: 50, tracking: 50, decision: 50, awareness: 50 } });
    const fan = entry('fan');
    expect(newsBetween(look([holder, fan]), [fan])).toEqual([]);
    expect(newsBetween(look([holder]), [])).toEqual([]);
  });

  it('does not release a holder removed when a new fan signs', () => {
    const holder = entry('holder');
    const fan = entry('fan');
    expect(newsBetween(look([holder]), [fan])).toEqual([
      { type: 'signed', role: 'entry', entry: fan, released: null },
    ]);
  });

  it('announces the full team once when a signing fills the final place', () => {
    const players = {
      entry: entry('entry'),
      sniper: entry('sniper', { archetype: 'sniper' }),
      anchor: entry('anchor', { archetype: 'anchor' }),
      clutch: entry('clutch', { archetype: 'clutch' }),
      shotcaller: entry('shotcaller', { archetype: 'shotcaller' }),
    };
    const four = [players.entry, players.sniper, players.anchor, players.clutch];
    const all = [...four, players.shotcaller];
    expect(newsBetween(look(four), all)).toEqual([
      { type: 'signed', role: 'shotcaller', entry: players.shotcaller, released: null },
      { type: 'team', five: players },
    ]);
    expect(newsBetween(look(all), all)).toEqual([]);
    const replacement = entry('replacement', { attrs: { ...players.entry.attrs, reaction: 90 } });
    expect(newsBetween(look(all), [...all, replacement])).toEqual([
      { type: 'signed', role: 'entry', entry: replacement, released: players.entry },
    ]);
  });

  it('orders simultaneous signings by timestamp rather than role or input order', () => {
    const later = entry('later', { at: 20 });
    const earlier = entry('earlier', { archetype: 'sniper', at: 10 });
    expect(newsBetween(look([]), [later, earlier])).toEqual([
      { type: 'signed', role: 'sniper', entry: earlier, released: null },
      { type: 'signed', role: 'entry', entry: later, released: null },
    ]);
  });

  it('does not announce a team completed without a new signing', () => {
    const four = [
      entry('entry'),
      entry('sniper', { archetype: 'sniper' }),
      entry('anchor', { archetype: 'anchor' }),
      entry('clutch', { archetype: 'clutch' }),
    ];
    const known = entry('known', { archetype: 'undiscovered' });
    const now = { ...known, archetype: 'shotcaller' as const };
    expect(newsBetween(look([...four, known]), [...four, now])).toEqual([]);
  });
});
