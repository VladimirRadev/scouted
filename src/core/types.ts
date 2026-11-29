export type DrillKind = 'reaction' | 'flick' | 'tracking' | 'decision' | 'awareness';

/** The fixed order of the combine. */
export const DRILL_ORDER: readonly DrillKind[] = ['reaction', 'flick', 'tracking', 'decision', 'awareness'];

export interface Vec {
  x: number;
  y: number;
}

/** Playfield size in the drill's own units (the renderer maps it to screen pixels). */
export interface Arena {
  w: number;
  h: number;
}

export interface DrillResult {
  kind: DrillKind;
  /** 0..100 */
  score: number;
  stats: Record<string, number>;
}

export type FeedbackType =
  | 'go'
  | 'hit'
  | 'miss'
  | 'early'
  | 'timeout'
  | 'friendly'
  | 'expire'
  | 'hold'
  | 'spawn'
  | 'place'
  | 'reveal';

export interface FeedbackEvent {
  type: FeedbackType;
  x?: number;
  y?: number;
  /** e.g. reaction time in ms, or recall error in % */
  value?: number;
}

export interface Target {
  x: number;
  y: number;
  r: number;
  bornAt: number;
}

export type DrillView =
  | {
      kind: 'reaction';
      phase: 'wait' | 'go' | 'result' | 'early' | 'timeout';
      trial: number;
      trials: number;
      lastMs: number | null;
    }
  | { kind: 'flick'; target: Target; hits: number; misses: number; timeLeftMs: number }
  | { kind: 'tracking'; target: Target; onTarget: boolean; ratio: number; timeLeftMs: number; grace: boolean }
  | {
      kind: 'decision';
      target: (Target & { hostile: boolean; lifeMs: number }) | null;
      hits: number;
      friendlyFire: number;
      timeLeftMs: number;
    }
  | {
      kind: 'awareness';
      map: { x: number; y: number; size: number };
      phase: 'ready' | 'show' | 'recall' | 'reveal';
      round: number;
      rounds: number;
      pings: Vec[];
      /** how many pings this round (pings are hidden during recall) */
      count: number;
      placed: Vec[];
      phaseLeftMs: number;
    };

export interface Drill {
  readonly kind: DrillKind;
  start(now: number): void;
  /** Advance the drill clock. Safe to call with large time jumps. */
  update(now: number): void;
  pointerDown(p: Vec, now: number): void;
  pointerMove(p: Vec, now: number): void;
  done(): boolean;
  result(): DrillResult;
  view(now: number): DrillView;
  /** Returns and clears the feedback events (for sound and particles). */
  drainEvents(): FeedbackEvent[];
  /** 0..1 for the HUD progress bar. */
  progress(now: number): number;
}

export function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
