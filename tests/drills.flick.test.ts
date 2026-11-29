import { describe, expect, it } from 'vitest';
import { FlickDrill } from '../src/core/drills/flick';
import { mulberry32 } from '../src/core/rng';
import { dist } from '../src/core/types';
import { ARENA, runFrames } from './helpers';

function make(seed = 1) {
  const d = new FlickDrill(mulberry32(seed), ARENA);
  d.start(0);
  return d;
}

function target(d: FlickDrill, now: number) {
  const v = d.view(now);
  if (v.kind !== 'flick') throw new Error('wrong view');
  return v.target;
}

describe('FlickDrill', () => {
  it('a click on the target scores a hit and moves the target far enough away', () => {
    const d = make();
    const t1 = target(d, 0);
    d.pointerDown({ x: t1.x, y: t1.y }, 400);
    const t2 = target(d, 400);
    expect(dist(t1, t2)).toBeGreaterThanOrEqual(0.3 * Math.min(ARENA.w, ARENA.h) - 1e-9);
    expect(d.view(400)).toMatchObject({ hits: 1, misses: 0 });
    expect(d.drainEvents().map((e) => e.type)).toEqual(expect.arrayContaining(['hit']));
  });

  it('a click away from the target is a miss', () => {
    const d = make();
    const t = target(d, 0);
    d.pointerDown({ x: t.x + t.r * 3, y: t.y }, 100);
    expect(d.view(100)).toMatchObject({ hits: 0, misses: 1 });
  });

  it('runs for exactly 10 seconds, then ignores input', () => {
    const d = make();
    d.update(9_999);
    expect(d.done()).toBe(false);
    d.update(10_000);
    expect(d.done()).toBe(true);
    const t = target(d, 10_000);
    d.pointerDown({ x: t.x, y: t.y }, 10_001);
    expect(d.result().stats.hits).toBe(0);
  });

  it('targets always spawn fully inside the arena', () => {
    const d = make(5);
    let now = 0;
    for (let i = 0; i < 400; i++) {
      const t = target(d, now);
      expect(t.x - t.r).toBeGreaterThanOrEqual(0);
      expect(t.y - t.r).toBeGreaterThanOrEqual(0);
      expect(t.x + t.r).toBeLessThanOrEqual(ARENA.w);
      expect(t.y + t.r).toBeLessThanOrEqual(ARENA.h);
      now += 20;
      d.pointerDown({ x: t.x, y: t.y }, now);
    }
  });

  it('a perfect player scores 100 and reports flick time', () => {
    const d = make(2);
    runFrames(d, 0, 20_000, (now) => {
      const t = target(d, now);
      if (now - t.bornAt >= 450) d.pointerDown({ x: t.x, y: t.y }, now);
    });
    const r = d.result();
    expect(r.stats.hits).toBeGreaterThanOrEqual(19);
    expect(r.stats.accuracy).toBe(100);
    expect(r.stats.avgFlickMs).toBeGreaterThanOrEqual(450);
    expect(r.score).toBe(100);
  });
});
