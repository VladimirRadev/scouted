import { randRange, type Rng } from '../rng';
import { awarenessScore } from '../scoring';
import type { Arena, Drill, DrillResult, DrillView, FeedbackEvent, Vec } from '../types';
import { EventQueue, mean, round1 } from './base';

const ROUNDS = [2, 3, 3] as const;
const READY_MS = 500;
const SHOW_MS = 900;
const RECALL_MS = 4000;
const REVEAL_MS = 900;
const MISSING_ERROR = 0.5;

type Phase = 'ready' | 'show' | 'recall' | 'reveal';

/** Minimap recall: enemy pings flash for 0.9 s, then tap where they were. */
export class AwarenessDrill implements Drill {
  readonly kind = 'awareness' as const;
  private phase: Phase = 'ready';
  private phaseStart = 0;
  private round = 0;
  private pings: Vec[] = [];
  private placed: Vec[] = [];
  private errors: number[] = [];
  private finished = false;
  private q = new EventQueue();
  readonly map: { x: number; y: number; size: number };

  constructor(
    private readonly rng: Rng,
    arena: Arena,
  ) {
    const size = 0.78 * Math.min(arena.w, arena.h);
    this.map = { x: (arena.w - size) / 2, y: (arena.h - size) / 2, size };
  }

  start(now: number): void {
    this.phase = 'ready';
    this.phaseStart = now;
  }

  private makePings(k: number): Vec[] {
    const { x, y, size } = this.map;
    const pad = 0.1 * size;
    const out: Vec[] = [];
    for (let tries = 0; out.length < k && tries < 500; tries++) {
      const p = { x: randRange(this.rng, x + pad, x + size - pad), y: randRange(this.rng, y + pad, y + size - pad) };
      if (out.every((o) => Math.hypot(o.x - p.x, o.y - p.y) > 0.28 * size)) out.push(p);
    }
    return out;
  }

  /** Best one-to-one matching of taps to pings (k <= 3, so brute force over permutations). */
  private score(): void {
    const k = this.pings.length;
    const perms = permutations(k);
    let best: number[] | null = null;
    let bestSum = Infinity;
    for (const perm of perms) {
      const errs = perm.map((pi, i) => {
        const tap = this.placed[i];
        const ping = this.pings[pi]!;
        return tap ? Math.hypot(tap.x - ping.x, tap.y - ping.y) / this.map.size : MISSING_ERROR;
      });
      const sum = errs.reduce((a, b) => a + b, 0);
      if (sum < bestSum) {
        bestSum = sum;
        best = errs;
      }
    }
    for (const e of best ?? []) this.errors.push(Math.min(e, MISSING_ERROR));
    this.q.push({ type: 'reveal', value: round1((100 * bestSum) / Math.max(1, k)) });
  }

  update(now: number): void {
    for (let guard = 0; guard < 20 && !this.finished; guard++) {
      const el = now - this.phaseStart;
      if (this.phase === 'ready' && el >= READY_MS) {
        this.pings = this.makePings(ROUNDS[this.round]!);
        this.placed = [];
        this.phase = 'show';
        this.phaseStart += READY_MS;
        this.q.push({ type: 'spawn' });
      } else if (this.phase === 'show' && el >= SHOW_MS) {
        this.phase = 'recall';
        this.phaseStart += SHOW_MS;
      } else if (this.phase === 'recall' && el >= RECALL_MS) {
        this.score();
        this.phase = 'reveal';
        this.phaseStart += RECALL_MS;
      } else if (this.phase === 'reveal' && el >= REVEAL_MS) {
        this.round++;
        if (this.round >= ROUNDS.length) this.finished = true;
        else {
          this.phase = 'ready';
          this.phaseStart += REVEAL_MS;
        }
      } else break;
    }
  }

  pointerDown(p: Vec, now: number): void {
    if (this.finished) return;
    this.update(now);
    if (this.phase !== 'recall' || this.finished) return;
    const { x, y, size } = this.map;
    const tap = { x: Math.min(x + size, Math.max(x, p.x)), y: Math.min(y + size, Math.max(y, p.y)) };
    this.placed.push(tap);
    this.q.push({ type: 'place', x: tap.x, y: tap.y });
    if (this.placed.length >= this.pings.length) {
      this.score();
      this.phase = 'reveal';
      this.phaseStart = now;
    }
  }

  pointerMove(): void {}

  done(): boolean {
    return this.finished;
  }

  result(): DrillResult {
    const total = ROUNDS.reduce((a, b) => a + b, 0);
    const errs = [...this.errors];
    while (errs.length < total) errs.push(MISSING_ERROR);
    const avg = mean(errs);
    return {
      kind: this.kind,
      score: awarenessScore(avg),
      stats: { avgErrorPct: round1(100 * avg), perfect: errs.filter((e) => e < 0.06).length },
    };
  }

  view(now: number): DrillView {
    const showPings = this.phase === 'show' || this.phase === 'reveal';
    const len = { ready: READY_MS, show: SHOW_MS, recall: RECALL_MS, reveal: REVEAL_MS }[this.phase];
    return {
      kind: 'awareness',
      map: this.map,
      phase: this.phase,
      round: Math.min(this.round, ROUNDS.length - 1),
      rounds: ROUNDS.length,
      pings: showPings ? this.pings : [],
      count: this.pings.length,
      placed: this.placed,
      phaseLeftMs: Math.max(0, len - (now - this.phaseStart)),
    };
  }

  drainEvents(): FeedbackEvent[] {
    return this.q.drain();
  }

  progress(): number {
    return this.finished ? 1 : this.round / ROUNDS.length;
  }
}

function permutations(k: number): number[][] {
  const base = Array.from({ length: k }, (_, i) => i);
  if (k <= 1) return [base];
  const out: number[][] = [];
  const rec = (rest: number[], acc: number[]) => {
    if (rest.length === 0) out.push(acc);
    rest.forEach((v, i) => rec([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, v]));
  };
  rec(base, []);
  return out;
}
