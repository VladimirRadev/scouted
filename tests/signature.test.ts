import { describe, expect, it } from 'vitest';
import { decodeSignature, encodeSignature, isSignature, MAX_SIG } from '../src/core/signature';

const wave = (n: number, y = 0.5) => Array.from({ length: n }, (_, i) => ({ x: i / (n - 1), y: y + 0.3 * Math.sin((24 * i) / n) }));

describe('signature', () => {
  it('keeps the shape: ends exact, every point close to the drawn line', () => {
    const drawn = wave(2000);
    const [back] = decodeSignature(encodeSignature([drawn]));
    expect(back![0]!.x).toBeCloseTo(0, 2);
    expect(back!.at(-1)!.x).toBeCloseTo(1, 2);
    for (const p of back!) expect(Math.min(...drawn.map((d) => Math.hypot(d.x - p.x, d.y - p.y)))).toBeLessThan(0.02);
  });

  it('stays short for the QR code, however much a fan scribbles', () => {
    const sig = encodeSignature(Array.from({ length: 60 }, (_, i) => wave(500, (i % 10) / 10)));
    expect(sig.length).toBeLessThanOrEqual(MAX_SIG);
    expect(isSignature(sig)).toBe(true);
    expect(decodeSignature(sig)).toHaveLength(8);
  });

  it('keeps strokes in the order they were drawn and drops dots', () => {
    const back = decodeSignature(encodeSignature([[{ x: 0.5, y: 0.5 }], [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.1 }], wave(50)]));
    expect(back).toHaveLength(2);
    expect(back[0]![0]!.x).toBeCloseTo(0.1, 2);
  });

  it('accepts an empty signature and points outside the pad', () => {
    expect(encodeSignature([])).toBe('');
    expect(decodeSignature('')).toEqual([]);
    const [s] = decodeSignature(encodeSignature([[{ x: -3, y: 2 }, { x: 5, y: -1 }]]));
    for (const p of s!) for (const v of [p.x, p.y]) expect(v >= 0 && v <= 1).toBe(true);
  });

  it('rejects anything that is not a signature', () => {
    for (const bad of [null, 7, 'ab', 'abcd', '~', 'abc~', '<b>', 'a'.repeat(300)]) expect(isSignature(bad)).toBe(false);
  });
});
