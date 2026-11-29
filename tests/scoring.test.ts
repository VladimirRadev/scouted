import { describe, expect, it } from 'vitest';
import {
  awarenessScore,
  clamp01,
  decisionScore,
  flickScore,
  lerpScore,
  reactionScore,
  trackingScore,
} from '../src/core/scoring';

describe('scoring helpers', () => {
  it('clamp01 clamps', () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(0.25)).toBe(0.25);
  });

  it('lerpScore maps a value between worst and best to 0..100, either direction', () => {
    expect(lerpScore(170, 470, 170)).toBe(100);
    expect(lerpScore(170, 470, 470)).toBe(0);
    expect(lerpScore(170, 470, 320)).toBe(50);
    expect(lerpScore(0.9, 0.1, 0.5)).toBe(50);
    expect(lerpScore(170, 470, 50)).toBe(100);
  });
});

describe('drill scores', () => {
  it('reaction: faster average is better, 170 ms = 100, 470 ms = 0', () => {
    expect(reactionScore(170)).toBe(100);
    expect(reactionScore(470)).toBe(0);
    expect(reactionScore(250)).toBeGreaterThan(reactionScore(300));
  });

  it('flick: more effective hits score higher, misses cost half a hit', () => {
    expect(flickScore(17, 0)).toBe(100);
    expect(flickScore(3, 0)).toBe(0);
    expect(flickScore(10, 0)).toBeGreaterThan(flickScore(10, 4));
    expect(flickScore(10, 4)).toBe(flickScore(8, 0));
  });

  it('tracking: 85% on target = 100, 15% = 0', () => {
    expect(trackingScore(0.85)).toBe(100);
    expect(trackingScore(0.15)).toBe(0);
    expect(trackingScore(0.5)).toBe(50);
  });

  it('decision: friendly fire hurts more than a missed hostile', () => {
    const base = { hostileHits: 8, missedHostiles: 0, friendlyFire: 0, correctHolds: 4, avgRtMs: 400 };
    const missed = decisionScore({ ...base, hostileHits: 7, missedHostiles: 1 });
    const ff = decisionScore({ ...base, correctHolds: 3, friendlyFire: 1 });
    expect(decisionScore(base)).toBeGreaterThan(missed);
    expect(missed).toBeGreaterThan(ff);
  });

  it('decision: faster correct shots score higher', () => {
    const base = { hostileHits: 8, missedHostiles: 0, friendlyFire: 0, correctHolds: 4 };
    expect(decisionScore({ ...base, avgRtMs: 320 })).toBeGreaterThan(decisionScore({ ...base, avgRtMs: 650 }));
    expect(decisionScore({ ...base, avgRtMs: 300 })).toBe(100);
  });

  it('decision: no targets at all is 0, not NaN', () => {
    expect(decisionScore({ hostileHits: 0, missedHostiles: 0, friendlyFire: 0, correctHolds: 0, avgRtMs: 0 })).toBe(0);
  });

  it('awareness: smaller average error is better', () => {
    expect(awarenessScore(0.04)).toBe(100);
    expect(awarenessScore(0.3)).toBe(0);
    expect(awarenessScore(0.1)).toBeGreaterThan(awarenessScore(0.2));
  });

  it('all scores are integers in 0..100', () => {
    for (const v of [reactionScore(233.3), flickScore(9, 1), trackingScore(0.33), awarenessScore(0.123)]) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
  });
});
