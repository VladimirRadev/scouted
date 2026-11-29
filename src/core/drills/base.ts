import { randRange, type Rng } from '../rng';
import type { Arena, FeedbackEvent, Vec } from '../types';

export class EventQueue {
  private events: FeedbackEvent[] = [];
  push(e: FeedbackEvent): void {
    // Bounded: a renderer that stops draining (tab hidden) must not grow memory.
    if (this.events.length < 64) this.events.push(e);
  }
  drain(): FeedbackEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }
}

/** A random point at least `r + pad` inside the arena and, when possible, `minDist` from `avoid`. */
export function spawnPoint(rng: Rng, arena: Arena, r: number, avoid: Vec | null, minDist: number): Vec {
  const pad = r * 1.6;
  let best: Vec = { x: arena.w / 2, y: arena.h / 2 };
  let bestD = -1;
  for (let i = 0; i < 24; i++) {
    const p = { x: randRange(rng, pad, arena.w - pad), y: randRange(rng, pad, arena.h - pad) };
    if (!avoid) return p;
    const d = Math.hypot(p.x - avoid.x, p.y - avoid.y);
    if (d >= minDist) return p;
    if (d > bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

export function mean(xs: readonly number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
