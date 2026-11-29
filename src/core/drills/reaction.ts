import { randRange, type Rng } from '../rng';
import { reactionScore } from '../scoring';
import type { Arena, Drill, DrillResult, DrillView, FeedbackEvent, Vec } from '../types';
import { EventQueue, mean } from './base';

const TRIALS = 3;
const WAIT_MIN = 900;
const WAIT_MAX = 2400;
const GO_TIMEOUT = 1000;
const FEEDBACK_MS = 650;
const EARLY_PENALTY = 500;
/** Faster than any human visual reaction: the player clicked in anticipation. */
const ANTICIPATION_MS = 100;

type Phase = 'wait' | 'go' | 'result' | 'early' | 'timeout';

/** "Wait for the sky to flash, then click": three trials, average reaction time. */
export class ReactionDrill implements Drill {
  readonly kind = 'reaction' as const;
  private phase: Phase = 'wait';
  private phaseStart = 0;
  private waitMs = 0;
  private trial = 0;
  private times: number[] = [];
  private clean: number[] = [];
  private early = 0;
  private lastMs: number | null = null;
  private finished = false;
  private q = new EventQueue();

  constructor(
    private readonly rng: Rng,
    _arena: Arena,
  ) {}

  start(now: number): void {
    this.beginWait(now);
  }

  private beginWait(at: number): void {
    this.phase = 'wait';
    this.phaseStart = at;
    this.waitMs = randRange(this.rng, WAIT_MIN, WAIT_MAX);
  }

  private feedback(phase: Phase, at: number): void {
    this.phase = phase;
    this.phaseStart = at;
  }

  update(now: number): void {
    // Loop so one big time jump walks through every phase it skipped.
    for (let guard = 0; guard < 20 && !this.finished; guard++) {
      if (this.phase === 'wait' && now - this.phaseStart >= this.waitMs) {
        const goAt = this.phaseStart + this.waitMs;
        this.phase = 'go';
        this.phaseStart = goAt;
        this.q.push({ type: 'go' });
      } else if (this.phase === 'go' && now - this.phaseStart >= GO_TIMEOUT) {
        this.record(GO_TIMEOUT, false);
        this.q.push({ type: 'timeout' });
        this.feedback('timeout', this.phaseStart + GO_TIMEOUT);
      } else if (this.phase !== 'wait' && this.phase !== 'go' && now - this.phaseStart >= FEEDBACK_MS) {
        const next = this.phaseStart + FEEDBACK_MS;
        this.trial++;
        if (this.trial >= TRIALS) this.finished = true;
        else this.beginWait(next);
      } else break;
    }
  }

  private record(ms: number, clean: boolean): void {
    this.times.push(ms);
    if (clean) this.clean.push(ms);
    this.lastMs = ms;
  }

  pointerDown(_p: Vec, now: number): void {
    if (this.finished) return;
    this.update(now);
    if (this.finished) return;
    const anticipated = this.phase === 'go' && now - this.phaseStart < ANTICIPATION_MS;
    if (this.phase === 'wait' || anticipated) {
      this.early++;
      this.record(EARLY_PENALTY, false);
      this.q.push({ type: 'early' });
      this.feedback('early', now);
    } else if (this.phase === 'go') {
      const rt = now - this.phaseStart;
      this.record(rt, true);
      this.q.push({ type: 'hit', value: Math.round(rt) });
      this.feedback('result', now);
    }
  }

  pointerMove(): void {}

  done(): boolean {
    return this.finished;
  }

  result(): DrillResult {
    const avg = this.times.length ? mean(this.times) : GO_TIMEOUT;
    return {
      kind: this.kind,
      score: reactionScore(avg),
      stats: {
        avgMs: Math.round(avg),
        bestMs: this.clean.length ? Math.round(Math.min(...this.clean)) : 0,
        early: this.early,
      },
    };
  }

  view(_now?: number): DrillView {
    return {
      kind: 'reaction',
      phase: this.phase,
      trial: Math.min(this.trial, TRIALS - 1),
      trials: TRIALS,
      lastMs: this.lastMs === null ? null : Math.round(this.lastMs),
    };
  }

  drainEvents(): FeedbackEvent[] {
    return this.q.drain();
  }

  progress(_now?: number): number {
    return this.finished ? 1 : this.trial / TRIALS;
  }
}
