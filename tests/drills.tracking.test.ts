import { describe, expect, it } from 'vitest';
import { TrackingDrill } from '../src/core/drills/tracking';
import { mulberry32 } from '../src/core/rng';
import { ARENA, runFrames } from './helpers';

function make(seed = 1) {
  const d = new TrackingDrill(mulberry32(seed), ARENA);
  d.start(0);
  return d;
}

describe('TrackingDrill', () => {
  it('a cursor glued to the target scores 100', () => {
    const d = make();
    runFrames(d, 0, 20_000, (now) => {
      const v = d.view(now);
      if (v.kind !== 'tracking') throw new Error('wrong view');
      d.pointerMove({ x: v.target.x, y: v.target.y }, now);
    });
    const r = d.result();
    expect(r.stats.onTargetPct).toBeGreaterThan(95);
    expect(r.score).toBe(100);
  });

  it('no pointer at all scores 0', () => {
    const d = make();
    d.update(20_000);
    expect(d.done()).toBe(true);
    expect(d.result().score).toBe(0);
    expect(d.result().stats.onTargetPct).toBe(0);
  });

  it('the first 0.5 s is a grace period that does not count', () => {
    const d = make();
    const v0 = d.view(0);
    if (v0.kind !== 'tracking') throw new Error('wrong view');
    expect(v0.grace).toBe(true);
    // on target only during grace, then far away
    runFrames(d, 0, 20_000, (now) => {
      const v = d.view(now);
      if (v.kind !== 'tracking') throw new Error('wrong view');
      if (now < 500) d.pointerMove({ x: v.target.x, y: v.target.y }, now);
      else d.pointerMove({ x: -999, y: -999 }, now);
    });
    expect(d.result().stats.onTargetPct).toBe(0);
  });

  it('the target stays inside the arena and keeps moving', () => {
    const d = make(4);
    let prev: { x: number; y: number } | null = null;
    let moved = 0;
    for (let now = 0; now <= 8000; now += 50) {
      d.update(now);
      const v = d.view(now);
      if (v.kind !== 'tracking') throw new Error('wrong view');
      expect(v.target.x - v.target.r).toBeGreaterThanOrEqual(0);
      expect(v.target.x + v.target.r).toBeLessThanOrEqual(ARENA.w);
      expect(v.target.y - v.target.r).toBeGreaterThanOrEqual(0);
      expect(v.target.y + v.target.r).toBeLessThanOrEqual(ARENA.h);
      if (prev) moved += Math.hypot(v.target.x - prev.x, v.target.y - prev.y);
      prev = { x: v.target.x, y: v.target.y };
    }
    expect(moved).toBeGreaterThan(2000);
  });
});

describe('float-safe end', () => {
  it('tracking drill started at an awkward float time still ends', () => {
    const start = 216.66666666666666; // (start + 8000) - start < 8000
    const d = new TrackingDrill(mulberry32(4), ARENA);
    d.start(start);
    d.update(start + 8_000);
    expect(d.done()).toBe(true);
  });
});
