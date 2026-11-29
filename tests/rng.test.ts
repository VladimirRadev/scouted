import { describe, expect, it } from 'vitest';
import { hashString, mulberry32, randRange, pick } from '../src/core/rng';

describe('rng', () => {
  it('is deterministic for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
  });

  it('differs for different seeds', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    const same = Array.from({ length: 20 }, () => a() === b()).filter(Boolean).length;
    expect(same).toBeLessThan(2);
  });

  it('stays in [0, 1)', () => {
    const r = mulberry32(7);
    for (let i = 0; i < 10_000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('hashString is stable and spreads values', () => {
    expect(hashString('scouted')).toBe(hashString('scouted'));
    expect(hashString('a')).not.toBe(hashString('b'));
    expect(hashString('')).toBeGreaterThanOrEqual(0);
  });

  it('randRange and pick respect bounds', () => {
    const r = mulberry32(9);
    for (let i = 0; i < 1000; i++) {
      const v = randRange(r, 5, 10);
      expect(v).toBeGreaterThanOrEqual(5);
      expect(v).toBeLessThan(10);
    }
    const items = ['x', 'y', 'z'] as const;
    for (let i = 0; i < 100; i++) expect(items).toContain(pick(r, items));
  });
});
