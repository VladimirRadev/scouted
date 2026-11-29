import { randRange, type Rng } from '../rng';
import { trackingScore } from '../scoring';
import type { Arena, Drill, DrillResult, DrillView, FeedbackEvent, Target, Vec } from '../types';
import { dist } from '../types';
import { EventQueue, round1 } from './base';

const DURATION = 8_000;
const GRACE = 500;

/** Keep the cursor on a drifting orb. Smooth sum-of-sines path, seeded per session. */
export class TrackingDrill implements Drill {
  readonly kind = 'tracking' as const;
  private startAt = 0;
  private last = 0;
  private counted = 0;
  private on = 0;
  private pointer: Vec | null = null;
  private onTarget = false;
  private q = new EventQueue();
  private readonly r: number;
  private readonly w: number[];
  private readonly ph: number[];

  constructor(
    rng: Rng,
    private readonly arena: Arena,
  ) {
    this.r = 0.06 * Math.min(arena.w, arena.h);
    // Angular speeds (rad/s) tuned so a first-time player stays on target about half the time.
    this.w = [randRange(rng, 0.8, 1.3), randRange(rng, 1.7, 2.4), randRange(rng, 0.7, 1.2), randRange(rng, 1.6, 2.2)];
    this.ph = [0, 1, 2, 3].map(() => randRange(rng, 0, Math.PI * 2));
  }

  start(now: number): void {
    this.startAt = now;
    this.last = now;
  }

  /** Target centre at drill time `t` (ms). Amplitudes keep the whole orb inside the arena. */
  targetAt(t: number): Vec {
    const s = t / 1000;
    const ax = this.arena.w / 2 - this.r * 1.5;
    const ay = this.arena.h / 2 - this.r * 1.5;
    const [w0, w1, w2, w3] = this.w as [number, number, number, number];
    const [p0, p1, p2, p3] = this.ph as [number, number, number, number];
    return {
      x: this.arena.w / 2 + ax * (0.62 * Math.sin(w0 * s + p0) + 0.38 * Math.sin(w1 * s + p1)),
      y: this.arena.h / 2 + ay * (0.62 * Math.sin(w2 * s + p2) + 0.38 * Math.sin(w3 * s + p3)),
    };
  }

  update(now: number): void {
    const end = this.startAt + DURATION;
    const to = Math.min(now, end);
    if (to <= this.last) return;
    // Integrate in steps of at most 1/60 s so a long frame does not count as one sample.
    let t = this.last;
    while (t < to) {
      const step = Math.min(1000 / 60, to - t);
      const mid = t + step / 2 - this.startAt;
      if (mid >= GRACE) {
        this.counted += step;
        const hit = this.pointer !== null && dist(this.pointer, this.targetAt(mid)) <= this.r;
        if (hit) this.on += step;
      }
      t += step;
    }
    this.last = to;
    const cur = this.targetAt(to - this.startAt);
    const was = this.onTarget;
    this.onTarget = this.pointer !== null && dist(this.pointer, cur) <= this.r;
    if (this.onTarget !== was && this.onTarget) this.q.push({ type: 'hit', x: cur.x, y: cur.y });
  }

  pointerDown(p: Vec, now: number): void {
    this.pointerMove(p, now);
  }

  pointerMove(p: Vec, now: number): void {
    this.update(now);
    this.pointer = { x: p.x, y: p.y };
  }

  done(): boolean {
    // `last` is clamped to exactly startAt + DURATION, so compare to that sum (float-safe).
    return this.last >= this.startAt + DURATION;
  }

  private ratio(): number {
    return this.counted > 0 ? this.on / this.counted : 0;
  }

  result(): DrillResult {
    const ratio = this.ratio();
    return { kind: this.kind, score: trackingScore(ratio), stats: { onTargetPct: round1(100 * ratio) } };
  }

  view(now: number): DrillView {
    const t = Math.min(now - this.startAt, DURATION);
    const c = this.targetAt(t);
    const target: Target = { x: c.x, y: c.y, r: this.r, bornAt: this.startAt };
    return {
      kind: 'tracking',
      target,
      onTarget: this.onTarget,
      ratio: this.ratio(),
      timeLeftMs: Math.max(0, DURATION - t),
      grace: t < GRACE,
    };
  }

  drainEvents(): FeedbackEvent[] {
    return this.q.drain();
  }

  progress(now: number): number {
    return Math.min(1, (now - this.startAt) / DURATION);
  }
}
