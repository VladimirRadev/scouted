import { AwarenessDrill } from './drills/awareness';
import { DecisionDrill } from './drills/decision';
import { FlickDrill } from './drills/flick';
import { ReactionDrill } from './drills/reaction';
import { TrackingDrill } from './drills/tracking';
import { buildReport, sanitizeCallsign, type Report } from './report';
import { mulberry32, type Rng } from './rng';
import { DRILL_ORDER, type Arena, type Drill, type DrillKind, type DrillResult, type Vec } from './types';

export type Phase = 'attract' | 'callsign' | 'intro' | 'drill' | 'results';

export const SESSION_DEFAULTS = {
  /** Drill title card before each drill. */
  introMs: 1700,
  /** Nobody types a callsign for this long: back to attract. */
  callsignIdleMs: 30_000,
  /** No pointer input for this long inside one drill (or intro): the player walked away.
   *  Longer than the longest input-free stretch a present player can have (map awareness: 3 x 6.3 s). */
  drillIdleMs: 20_000,
  /** Two whole drills in a row without any input also means the player walked away. */
  quietDrillsLimit: 2,
  /** The report stays up this long, then the booth resets for the next fan. */
  resultsIdleMs: 25_000,
};

export type SessionConfig = typeof SESSION_DEFAULTS;

export type SessionEvent =
  | { type: 'phase'; phase: Phase }
  | { type: 'drillStart'; kind: DrillKind; index: number }
  | { type: 'drillEnd'; result: DrillResult }
  | { type: 'finished'; report: Report }
  | { type: 'aborted'; reason: 'idle' };

export function makeDrill(kind: DrillKind, rng: Rng, arena: Arena): Drill {
  switch (kind) {
    case 'reaction':
      return new ReactionDrill(rng, arena);
    case 'flick':
      return new FlickDrill(rng, arena);
    case 'tracking':
      return new TrackingDrill(rng, arena);
    case 'decision':
      return new DecisionDrill(rng, arena);
    case 'awareness':
      return new AwarenessDrill(rng, arena);
  }
}

/**
 * The booth state machine. Pure and clock-driven: the UI calls tick(now) every frame and forwards
 * pointer input; every way out of a run (finish, walk-away, next player) goes through one reset path.
 */
export class BoothSession {
  phase: Phase = 'attract';
  drillIndex = 0;
  callsign = '';
  report: Report | null = null;
  private drill: Drill | null = null;
  private results: DrillResult[] = [];
  private phaseStart = 0;
  private lastInput = 0;
  private rng: Rng = mulberry32(1);
  private inputsInDrill = 0;
  private quietDrills = 0;
  private arena: Arena = { w: 1600, h: 900 };

  constructor(private readonly cfg: SessionConfig = SESSION_DEFAULTS) {}

  private setPhase(phase: Phase, now: number, out: SessionEvent[]): void {
    this.phase = phase;
    this.phaseStart = now;
    out.push({ type: 'phase', phase });
  }

  /** Clears everything that belongs to one player. */
  private clearRun(): void {
    this.drill = null;
    this.results = [];
    this.drillIndex = 0;
    this.report = null;
    this.inputsInDrill = 0;
    this.quietDrills = 0;
  }

  private toAttract(now: number, out: SessionEvent[]): void {
    this.clearRun();
    this.callsign = '';
    this.setPhase('attract', now, out);
  }

  begin(now: number): SessionEvent[] {
    const out: SessionEvent[] = [];
    if (this.phase !== 'attract') return out;
    this.lastInput = now;
    this.setPhase('callsign', now, out);
    return out;
  }

  submitCallsign(raw: string, now: number, seed: number, arena: Arena): SessionEvent[] {
    const out: SessionEvent[] = [];
    if (this.phase !== 'callsign') return out;
    const rng = mulberry32(seed);
    this.callsign = sanitizeCallsign(raw) || `SKY${String(Math.floor(rng() * 1000)).padStart(3, '0')}`;
    this.startRun(now, seed, arena, out);
    return out;
  }

  private startRun(now: number, seed: number, arena: Arena, out: SessionEvent[]): void {
    this.clearRun();
    this.rng = mulberry32(seed ^ 0x9e3779b9);
    this.arena = arena;
    this.lastInput = now;
    this.setPhase('intro', now, out);
  }

  playAgain(now: number, seed: number, arena: Arena): SessionEvent[] {
    const out: SessionEvent[] = [];
    if (this.phase !== 'results') return out;
    this.startRun(now, seed, arena, out);
    return out;
  }

  nextPlayer(now: number): SessionEvent[] {
    const out: SessionEvent[] = [];
    this.toAttract(now, out);
    return out;
  }

  /** Any input that is not a drill pointer event (keyboard, buttons) keeps the screen alive. */
  touch(now: number): void {
    this.lastInput = Math.max(this.lastInput, now);
  }

  activeDrill(): Drill | null {
    return this.phase === 'drill' ? this.drill : null;
  }

  currentKind(): DrillKind | null {
    return this.phase === 'intro' || this.phase === 'drill' ? (DRILL_ORDER[this.drillIndex] ?? null) : null;
  }

  introLeftMs(now: number): number {
    return this.phase === 'intro' ? Math.max(0, this.cfg.introMs - (now - this.phaseStart)) : 0;
  }

  /** Time until the results screen resets itself (restarts on every touch). */
  resultsLeftMs(now: number): number {
    if (this.phase !== 'results') return 0;
    return Math.max(0, this.cfg.resultsIdleMs - (now - Math.max(this.lastInput, this.phaseStart)));
  }

  tick(now: number): SessionEvent[] {
    const out: SessionEvent[] = [];
    const idle = now - Math.max(this.lastInput, this.phaseStart);
    switch (this.phase) {
      case 'attract':
        break;
      case 'callsign':
        if (idle >= this.cfg.callsignIdleMs) this.toAttract(now, out);
        break;
      case 'intro':
        if (idle >= this.cfg.drillIdleMs) {
          this.toAttract(now, out);
          out.push({ type: 'aborted', reason: 'idle' });
        } else if (now - this.phaseStart >= this.cfg.introMs) {
          const kind = DRILL_ORDER[this.drillIndex]!;
          const seed = Math.floor(this.rng() * 4294967296);
          this.drill = makeDrill(kind, mulberry32(seed), this.arena);
          this.drill.start(now);
          this.setPhase('drill', now, out);
          out.push({ type: 'drillStart', kind, index: this.drillIndex });
        }
        break;
      case 'drill': {
        const d = this.drill!;
        d.update(now);
        if (d.done()) {
          const result = d.result();
          this.results.push(result);
          out.push({ type: 'drillEnd', result });
          this.drill = null;
          this.drillIndex++;
          this.quietDrills = this.inputsInDrill === 0 ? this.quietDrills + 1 : 0;
          this.inputsInDrill = 0;
          if (this.quietDrills >= this.cfg.quietDrillsLimit) {
            this.toAttract(now, out);
            out.push({ type: 'aborted', reason: 'idle' });
          } else if (this.drillIndex >= DRILL_ORDER.length) {
            this.report = buildReport(this.callsign, this.results);
            this.lastInput = now;
            this.setPhase('results', now, out);
            out.push({ type: 'finished', report: this.report });
          } else {
            this.setPhase('intro', now, out);
          }
        } else if (idle >= this.cfg.drillIdleMs) {
          this.toAttract(now, out);
          out.push({ type: 'aborted', reason: 'idle' });
        }
        break;
      }
      case 'results':
        if (idle >= this.cfg.resultsIdleMs) this.toAttract(now, out);
        break;
    }
    return out;
  }

  pointerDown(p: Vec, now: number): void {
    this.touch(now);
    const d = this.activeDrill();
    if (d) {
      this.inputsInDrill++;
      d.pointerDown(p, now);
    }
  }

  pointerMove(p: Vec, now: number): void {
    this.touch(now);
    const d = this.activeDrill();
    if (d) {
      this.inputsInDrill++;
      d.pointerMove(p, now);
    }
  }
}
