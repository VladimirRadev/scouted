import type { Rng } from '../rng';
import { flickScore } from '../scoring';
import type { Arena, Drill, DrillResult, DrillView, FeedbackEvent, Target, Vec } from '../types';
import { dist } from '../types';
import { EventQueue, mean, spawnPoint } from './base';

const DURATION = 10_000;

/** One target at a time, far from the last one: flick, click, repeat for 10 s. */
export class FlickDrill implements Drill {
  readonly kind = 'flick' as const;
  private startAt = 0;
  private now = 0;
  private target: Target;
  private hits = 0;
  private misses = 0;
  private flickTimes: number[] = [];
  private q = new EventQueue();
  private readonly r: number;

  constructor(
    private readonly rng: Rng,
    private readonly arena: Arena,
  ) {
    this.r = 0.05 * Math.min(arena.w, arena.h);
    this.target = { ...spawnPoint(rng, arena, this.r, null, 0), r: this.r, bornAt: 0 };
  }

  start(now: number): void {
    this.startAt = now;
    this.now = now;
    this.target.bornAt = now;
  }

  private spawn(now: number): void {
    const p = spawnPoint(this.rng, this.arena, this.r, this.target, 0.3 * Math.min(this.arena.w, this.arena.h));
    this.target = { ...p, r: this.r, bornAt: now };
    this.q.push({ type: 'spawn', x: p.x, y: p.y });
  }

  update(now: number): void {
    this.now = Math.max(this.now, now);
  }

  pointerDown(p: Vec, now: number): void {
    this.update(now);
    if (this.done()) return;
    if (dist(p, this.target) <= this.target.r * 1.1) {
      this.hits++;
      this.flickTimes.push(now - this.target.bornAt);
      this.q.push({ type: 'hit', x: this.target.x, y: this.target.y, value: Math.round(now - this.target.bornAt) });
      this.spawn(now);
    } else {
      this.misses++;
      this.q.push({ type: 'miss', x: p.x, y: p.y });
    }
  }

  pointerMove(): void {}

  done(): boolean {
    return this.now - this.startAt >= DURATION;
  }

  result(): DrillResult {
    const shots = this.hits + this.misses;
    return {
      kind: this.kind,
      score: flickScore(this.hits, this.misses),
      stats: {
        hits: this.hits,
        misses: this.misses,
        accuracy: shots ? Math.round((100 * this.hits) / shots) : 0,
        avgFlickMs: Math.round(mean(this.flickTimes)),
      },
    };
  }

  view(now: number): DrillView {
    return {
      kind: 'flick',
      target: this.target,
      hits: this.hits,
      misses: this.misses,
      timeLeftMs: Math.max(0, DURATION - (now - this.startAt)),
    };
  }

  drainEvents(): FeedbackEvent[] {
    return this.q.drain();
  }

  progress(now: number): number {
    return Math.min(1, (now - this.startAt) / DURATION);
  }
}
