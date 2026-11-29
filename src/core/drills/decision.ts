import { randRange, type Rng } from '../rng';
import { decisionScore } from '../scoring';
import type { Arena, Drill, DrillResult, DrillView, FeedbackEvent, Target, Vec } from '../types';
import { dist } from '../types';
import { EventQueue, mean, spawnPoint } from './base';

const DURATION = 10_000;
const HOSTILE_P = 0.62;

type Live = Target & { hostile: boolean; lifeMs: number };

/** Shoot / hold: click hostile spikes, never the allied shields. Targets get faster over 10 s. */
export class DecisionDrill implements Drill {
  readonly kind = 'decision' as const;
  private startAt = 0;
  private now = 0;
  private target: Live | null = null;
  private nextSpawnAt = 0;
  private last: Vec | null = null;
  private hostileHits = 0;
  private missedHostiles = 0;
  private friendlyFire = 0;
  private correctHolds = 0;
  private strays = 0;
  private rts: number[] = [];
  private q = new EventQueue();
  private readonly r: number;

  constructor(
    private readonly rng: Rng,
    private readonly arena: Arena,
  ) {
    this.r = 0.055 * Math.min(arena.w, arena.h);
  }

  start(now: number): void {
    this.startAt = now;
    this.now = now;
    this.nextSpawnAt = now + 350;
  }

  private lifeAt(t: number): number {
    // 1000 ms at the start, 720 ms at the end: pressure builds.
    return 1000 - 280 * Math.min(1, (t - this.startAt) / DURATION);
  }

  update(now: number): void {
    const end = this.startAt + DURATION;
    for (let guard = 0; guard < 200; guard++) {
      if (this.target) {
        const expireAt = this.target.bornAt + this.target.lifeMs;
        if (expireAt > now || expireAt > end) break;
        if (this.target.hostile) {
          this.missedHostiles++;
          this.q.push({ type: 'expire', x: this.target.x, y: this.target.y });
        } else {
          this.correctHolds++;
          this.q.push({ type: 'hold', x: this.target.x, y: this.target.y });
        }
        this.target = null;
        this.nextSpawnAt = expireAt + randRange(this.rng, 180, 420);
      } else {
        if (this.nextSpawnAt > now || this.nextSpawnAt >= end) break;
        const p = spawnPoint(this.rng, this.arena, this.r, this.last, 0.2 * Math.min(this.arena.w, this.arena.h));
        this.last = p;
        this.target = {
          ...p,
          r: this.r,
          bornAt: this.nextSpawnAt,
          hostile: this.rng() < HOSTILE_P,
          lifeMs: this.lifeAt(this.nextSpawnAt),
        };
        this.q.push({ type: 'spawn', x: p.x, y: p.y });
      }
    }
    this.now = Math.max(this.now, Math.min(now, end));
  }

  pointerDown(p: Vec, now: number): void {
    if (this.done()) return;
    this.update(now);
    if (this.done()) return;
    const t = this.target;
    if (t && now >= t.bornAt && dist(p, t) <= t.r * 1.1) {
      if (t.hostile) {
        this.hostileHits++;
        this.rts.push(now - t.bornAt);
        this.q.push({ type: 'hit', x: t.x, y: t.y, value: Math.round(now - t.bornAt) });
      } else {
        this.friendlyFire++;
        this.q.push({ type: 'friendly', x: t.x, y: t.y });
      }
      this.target = null;
      this.nextSpawnAt = now + randRange(this.rng, 180, 420);
    } else {
      this.strays++;
      this.q.push({ type: 'miss', x: p.x, y: p.y });
    }
  }

  pointerMove(): void {}

  done(): boolean {
    // Compare against the stored end, not `now - start >= DURATION`: float subtraction can fall short.
    return this.now >= this.startAt + DURATION;
  }

  result(): DrillResult {
    const tally = {
      hostileHits: this.hostileHits,
      missedHostiles: this.missedHostiles,
      friendlyFire: this.friendlyFire,
      correctHolds: this.correctHolds,
      avgRtMs: mean(this.rts),
    };
    return {
      kind: this.kind,
      score: decisionScore(tally),
      stats: { ...tally, avgRtMs: Math.round(tally.avgRtMs), strays: this.strays },
    };
  }

  view(now: number): DrillView {
    const t = this.target && now >= this.target.bornAt ? this.target : null;
    return {
      kind: 'decision',
      target: t,
      hits: this.hostileHits,
      friendlyFire: this.friendlyFire,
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
