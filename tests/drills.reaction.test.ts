import { describe, expect, it } from 'vitest';
import { ReactionDrill } from '../src/core/drills/reaction';
import { mulberry32 } from '../src/core/rng';
import { reactionScore } from '../src/core/scoring';
import { ARENA, runFrames } from './helpers';

function make(seed = 1) {
  const d = new ReactionDrill(mulberry32(seed), ARENA);
  d.start(0);
  return d;
}

describe('ReactionDrill', () => {
  it('records a 200 ms reaction on each of 3 trials', () => {
    const d = make();
    let goAt: number | null = null;
    runFrames(d, 0, 30_000, (now) => {
      const v = d.view(now);
      if (v.kind !== 'reaction') throw new Error('wrong view');
      if (v.phase === 'go' && goAt === null) goAt = now;
      if (v.phase !== 'go') goAt = null;
      if (goAt !== null && now - goAt >= 200) {
        d.pointerDown({ x: 1, y: 1 }, now);
        goAt = null;
      }
    });
    expect(d.done()).toBe(true);
    const r = d.result();
    expect(r.kind).toBe('reaction');
    expect(r.stats.early).toBe(0);
    // reactions are measured from the exact go moment, so frame alignment adds < 1 frame
    expect(r.stats.avgMs).toBeGreaterThanOrEqual(200);
    expect(r.stats.avgMs).toBeLessThan(200 + 17 + 1);
    expect(r.score).toBe(reactionScore(r.stats.avgMs!));
  });

  it('an early click costs a 500 ms penalty trial', () => {
    const d = make();
    d.update(100);
    d.pointerDown({ x: 0, y: 0 }, 100); // during the wait phase
    expect(d.view(100)).toMatchObject({ phase: 'early' });
    const events = d.drainEvents();
    expect(events.map((e) => e.type)).toContain('early');
    d.update(100_000);
    expect(d.done()).toBe(true);
    expect(d.result().stats.early).toBe(1);
  });

  it('no input at all times out every trial and still finishes', () => {
    const d = make(3);
    d.update(60_000);
    expect(d.done()).toBe(true);
    const r = d.result();
    expect(r.stats.avgMs).toBe(1000);
    expect(r.score).toBe(0);
  });

  it('the wait before "go" is random, between 0.9 and 2.4 s', () => {
    for (let seed = 1; seed < 30; seed++) {
      const d = make(seed);
      let goAt = -1;
      runFrames(d, 0, 5000, (now) => {
        const v = d.view(now);
        if (goAt < 0 && v.kind === 'reaction' && v.phase === 'go') goAt = now;
      });
      expect(goAt).toBeGreaterThanOrEqual(900);
      expect(goAt).toBeLessThanOrEqual(2400 + 17);
    }
  });

  it('ignores clicks after it is done', () => {
    const d = make();
    d.update(60_000);
    const before = d.result();
    d.pointerDown({ x: 0, y: 0 }, 60_001);
    expect(d.result()).toEqual(before);
  });
});

describe('ReactionDrill anticipation', () => {
  it('a click under 100 ms after go is anticipation, counted as early', () => {
    const d = new ReactionDrill(mulberry32(1), ARENA);
    d.start(0);
    let goAt = -1;
    for (let now = 0; now < 5000 && goAt < 0; now += 1) {
      d.update(now);
      const v = d.view(now);
      if (v.kind === 'reaction' && v.phase === 'go') goAt = now;
    }
    d.pointerDown({ x: 0, y: 0 }, goAt + 40);
    expect(d.view(goAt + 40)).toMatchObject({ phase: 'early' });
    d.update(100_000);
    expect(d.result().stats.early).toBe(1);
  });
});
