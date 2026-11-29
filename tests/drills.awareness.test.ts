import { describe, expect, it } from 'vitest';
import { AwarenessDrill } from '../src/core/drills/awareness';
import { mulberry32 } from '../src/core/rng';
import type { Vec } from '../src/core/types';
import { ARENA, runFrames } from './helpers';

function play(seed: number, place: (pings: Vec[]) => Vec[] | null) {
  const d = new AwarenessDrill(mulberry32(seed), ARENA);
  d.start(0);
  let remembered: Vec[] = [];
  let placedRound = -1;
  runFrames(d, 0, 60_000, (now) => {
    const v = d.view(now);
    if (v.kind !== 'awareness') throw new Error('wrong view');
    if (v.phase === 'show') remembered = v.pings.map((p) => ({ ...p }));
    if (v.phase === 'recall' && placedRound !== v.round) {
      placedRound = v.round;
      const taps = place(remembered);
      if (taps) for (const t of taps) d.pointerDown(t, now);
    }
  });
  return d;
}

describe('AwarenessDrill', () => {
  it('perfect recall scores 100 and counts every ping as perfect', () => {
    const d = play(1, (pings) => pings);
    expect(d.done()).toBe(true);
    const r = d.result();
    expect(r.stats.avgErrorPct).toBe(0);
    expect(r.stats.perfect).toBe(8); // 2 + 3 + 3 pings
    expect(r.score).toBe(100);
  });

  it('matches taps to pings in any order', () => {
    const d = play(2, (pings) => [...pings].reverse());
    expect(d.result().score).toBe(100);
  });

  it('no taps at all times out each round with the worst error', () => {
    const d = play(3, () => null);
    expect(d.done()).toBe(true);
    expect(d.result().stats.avgErrorPct).toBe(50);
    expect(d.result().score).toBe(0);
  });

  it('pings sit inside the minimap and apart from each other', () => {
    for (let seed = 1; seed < 40; seed++) {
      const d = new AwarenessDrill(mulberry32(seed), ARENA);
      d.start(0);
      d.update(600); // past the ready phase
      const v = d.view(600);
      if (v.kind !== 'awareness') throw new Error('wrong view');
      expect(v.phase).toBe('show');
      for (const p of v.pings) {
        expect(p.x).toBeGreaterThanOrEqual(v.map.x);
        expect(p.x).toBeLessThanOrEqual(v.map.x + v.map.size);
        expect(p.y).toBeGreaterThanOrEqual(v.map.y);
        expect(p.y).toBeLessThanOrEqual(v.map.y + v.map.size);
      }
      for (let i = 0; i < v.pings.length; i++)
        for (let j = i + 1; j < v.pings.length; j++)
          expect(Math.hypot(v.pings[i]!.x - v.pings[j]!.x, v.pings[i]!.y - v.pings[j]!.y)).toBeGreaterThan(
            0.2 * v.map.size,
          );
    }
  });

  it('pings are hidden during recall', () => {
    const d = new AwarenessDrill(mulberry32(1), ARENA);
    d.start(0);
    runFrames(d, 0, 5000, (now) => {
      const v = d.view(now);
      if (v.kind === 'awareness' && v.phase === 'recall') expect(v.pings).toEqual([]);
    });
  });
});
