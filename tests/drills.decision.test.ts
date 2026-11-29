import { describe, expect, it } from 'vitest';
import { DecisionDrill } from '../src/core/drills/decision';
import { mulberry32 } from '../src/core/rng';
import { ARENA, runFrames } from './helpers';

function play(seed: number, policy: 'smart' | 'all' | 'none', rtMs = 350) {
  const d = new DecisionDrill(mulberry32(seed), ARENA);
  d.start(0);
  runFrames(d, 0, 20_000, (now) => {
    const v = d.view(now);
    if (v.kind !== 'decision') throw new Error('wrong view');
    const t = v.target;
    if (!t || now - t.bornAt < rtMs) return;
    if (policy === 'all' || (policy === 'smart' && t.hostile)) d.pointerDown({ x: t.x, y: t.y }, now);
  });
  return d.result();
}

describe('DecisionDrill', () => {
  it('shooting only hostiles beats shooting everything, which beats doing nothing', () => {
    const smart = play(1, 'smart');
    const all = play(1, 'all');
    const none = play(1, 'none');
    expect(smart.stats.friendlyFire).toBe(0);
    expect(smart.stats.hostileHits).toBeGreaterThan(5);
    expect(smart.stats.correctHolds).toBeGreaterThan(0);
    expect(all.stats.friendlyFire).toBeGreaterThan(0);
    expect(none.stats.missedHostiles).toBeGreaterThan(5);
    expect(smart.score).toBeGreaterThan(all.score);
    expect(all.score).toBeGreaterThan(none.score);
  });

  it('faster correct shots score higher', () => {
    expect(play(2, 'smart', 300).score).toBeGreaterThan(play(2, 'smart', 600).score);
  });

  it('mixes hostiles and allies (roughly 60/40)', () => {
    const d = new DecisionDrill(mulberry32(9), ARENA);
    d.start(0);
    let hostile = 0;
    let ally = 0;
    let lastBorn = -1;
    runFrames(d, 0, 20_000, (now) => {
      const v = d.view(now);
      if (v.kind !== 'decision' || !v.target || v.target.bornAt === lastBorn) return;
      lastBorn = v.target.bornAt;
      if (v.target.hostile) hostile++;
      else ally++;
    });
    expect(hostile + ally).toBeGreaterThanOrEqual(8);
    expect(hostile).toBeGreaterThan(ally);
    expect(ally).toBeGreaterThan(0);
  });

  it('a click on empty space changes nothing in the score', () => {
    const d = new DecisionDrill(mulberry32(1), ARENA);
    d.start(0);
    d.pointerDown({ x: -100, y: -100 }, 10);
    expect(d.view(10)).toMatchObject({ hits: 0, friendlyFire: 0 });
    expect(d.result().stats.strays).toBe(1);
  });
});

describe('timed drills finish at any start time (float-safe end check)', () => {
  it('decision drill started at an awkward float time still ends', () => {
    const start = 8216.666666666666; // (start + 10000) - start === 9999.999999999998
    const d = new DecisionDrill(mulberry32(4), ARENA);
    d.start(start);
    d.update(start + 10_000);
    expect(d.done()).toBe(true);
  });
});
