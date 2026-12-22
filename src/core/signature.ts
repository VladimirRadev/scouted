import type { Vec } from './types';

/**
 * A fan's signature as a short string, so it fits in the board entry and in the QR link.
 * One stroke is a run of points, three base-64 characters each (9 bits x, 9 bits y); strokes are joined with '~'.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const STEPS = 511;
export const MAX_POINTS = 40;
export const MAX_SIG = MAX_POINTS * 3 + 12;
const SHAPE = /^(?:[\w-]{3})+(?:~(?:[\w-]{3})+)*$/;

export type Strokes = Vec[][];

/** '' means "signed without drawing" (keyboard, timeout). */
export const isSignature = (s: unknown): s is string => typeof s === 'string' && s.length <= MAX_SIG && (s === '' || SHAPE.test(s));

const lengthOf = (s: readonly Vec[]) => s.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - s[i - 1]!.x, p.y - s[i - 1]!.y) : 0), 0);

/** `n` points at even distances along the stroke, both ends kept. */
function resample(stroke: readonly Vec[], n: number): Vec[] {
  const step = lengthOf(stroke) / (n - 1);
  const out = [stroke[0]!];
  let next = step;
  let walked = 0;
  for (let i = 1; i < stroke.length && out.length < n - 1; i++) {
    const a = stroke[i - 1]!;
    const b = stroke[i]!;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    while (d > 0 && walked + d >= next && out.length < n - 1) {
      const t = (next - walked) / d;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      next += step;
    }
    walked += d;
  }
  return [...out, stroke.at(-1)!];
}

/** Points are 0..1 in both axes of the signing pad. Dots and the least important strokes are dropped. */
export function encodeSignature(strokes: Strokes): string {
  const kept = strokes
    .filter((s) => s.length > 1 && lengthOf(s) > 0.02)
    .map((s, i) => ({ s, i, len: lengthOf(s) }))
    .sort((a, b) => b.len - a.len)
    .slice(0, 8)
    .sort((a, b) => a.i - b.i);
  const total = kept.reduce((sum, k) => sum + k.len, 0);
  const spare = MAX_POINTS - kept.length * 2;
  const q = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * STEPS);
  return kept
    .map(({ s, len }) =>
      resample(s, 2 + Math.floor((spare * len) / total))
        .map((p) => {
          const n = (q(p.x) << 9) | q(p.y);
          return ALPHABET[n >> 12]! + ALPHABET[(n >> 6) & 63]! + ALPHABET[n & 63]!;
        })
        .join(''),
    )
    .join('~');
}

export function decodeSignature(sig: string): Strokes {
  if (!sig || !isSignature(sig)) return [];
  return sig.split('~').map((run) =>
    (run.match(/.{3}/g) ?? []).map((c) => {
      const n = (ALPHABET.indexOf(c[0]!) << 12) | (ALPHABET.indexOf(c[1]!) << 6) | ALPHABET.indexOf(c[2]!);
      return { x: (n >> 9) / STEPS, y: (n & 511) / STEPS };
    }),
  );
}
