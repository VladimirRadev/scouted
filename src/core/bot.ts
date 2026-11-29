import type { Rng } from './rng';
import type { Drill, Vec } from './types';

export type BotAction = { type: 'move' | 'down'; p: Vec };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Move {
  from: Vec;
  to: Vec;
  startAt: number;
  dur: number;
  clickAt: number | null;
}

/**
 * A simulated player with a skill level 0..1. It plays through the real drill models, so it drives
 * the attract-screen demo, the 500-run soak test and the gameplay footage in the demo video.
 */
export class Bot {
  cursor: Vec = { x: 800, y: 450 };
  private drill: Drill | null = null;
  private move: Move | null = null;
  private seenKey = '';
  private queue: { at: number; p: Vec }[] = [];
  private memory: Vec[] = [];

  constructor(
    private readonly rng: Rng,
    readonly skill: number,
  ) {}

  private noise(): number {
    return this.rng() + this.rng() + this.rng() - 1.5; // ~N(0, 0.5)
  }

  private planMove(to: Vec, now: number, latency: number, dur: number, click: boolean): void {
    this.move = { from: { ...this.cursor }, to, startAt: now + latency, dur, clickAt: click ? now + latency + dur : null };
  }

  private advance(now: number, out: BotAction[]): void {
    const m = this.move;
    if (!m) return;
    const t = Math.min(1, Math.max(0, (now - m.startAt) / m.dur));
    const e = ease(t);
    this.cursor = { x: lerp(m.from.x, m.to.x, e), y: lerp(m.from.y, m.to.y, e) };
    out.push({ type: 'move', p: { ...this.cursor } });
    if (m.clickAt !== null && now >= m.clickAt) {
      out.push({ type: 'down', p: { ...this.cursor } });
      m.clickAt = null;
    }
  }

  step(drill: Drill, now: number): BotAction[] {
    const out: BotAction[] = [];
    if (drill !== this.drill) {
      this.drill = drill;
      this.move = null;
      this.seenKey = '';
      this.queue = [];
      this.memory = [];
    }
    const s = this.skill;
    const v = drill.view(now);
    switch (v.kind) {
      case 'reaction': {
        const key = `${v.trial}:${v.phase}`;
        if (key !== this.seenKey) {
          this.seenKey = key;
          if (v.phase === 'go') {
            const rt = Math.max(130, lerp(430, 185, s) + 60 * this.noise());
            this.queue = [{ at: now + rt, p: { ...this.cursor } }];
          } else if (v.phase === 'wait' && this.rng() < (1 - s) * 0.12) {
            this.queue = [{ at: now + this.rng() * 700, p: { ...this.cursor } }];
          } else {
            this.queue = [];
          }
        }
        break;
      }
      case 'flick': {
        const t = v.target;
        const key = `${t.bornAt}:${t.x}`;
        const retry = this.move && this.move.clickAt === null && now - this.move.startAt - this.move.dur > 120;
        if (key !== this.seenKey || retry) {
          const first = key !== this.seenKey;
          this.seenKey = key;
          const errR = t.r * (first ? lerp(1.5, 0.35, s) : lerp(0.9, 0.2, s)) * Math.sqrt(this.rng());
          const ang = this.rng() * Math.PI * 2;
          const to = { x: t.x + Math.cos(ang) * errR, y: t.y + Math.sin(ang) * errR };
          const d = Math.hypot(to.x - this.cursor.x, to.y - this.cursor.y);
          const dur = (first ? lerp(700, 260, s) : lerp(260, 120, s)) * (0.6 + (0.4 * d) / 1000);
          this.planMove(to, now, first ? lerp(240, 110, s) : 60, Math.max(dur, d / 90 * (1000 / 60)), true);
        }
        this.advance(now, out);
        break;
      }
      case 'tracking': {
        const k = lerp(0.08, 0.45, s);
        const j = lerp(22, 3, s);
        this.cursor = {
          x: this.cursor.x + (v.target.x - this.cursor.x) * k + j * this.noise(),
          y: this.cursor.y + (v.target.y - this.cursor.y) * k + j * this.noise(),
        };
        out.push({ type: 'move', p: { ...this.cursor } });
        break;
      }
      case 'decision': {
        const t = v.target;
        if (t) {
          const key = `${t.bornAt}`;
          if (key !== this.seenKey) {
            this.seenKey = key;
            const shoot = this.rng() < (t.hostile ? lerp(0.78, 0.98, s) : lerp(0.35, 0.02, s));
            const rt = Math.max(200, lerp(620, 290, s) + 70 * this.noise());
            const err = t.r * lerp(0.9, 0.3, s) * Math.sqrt(this.rng());
            const ang = this.rng() * Math.PI * 2;
            const to = { x: t.x + Math.cos(ang) * err, y: t.y + Math.sin(ang) * err };
            if (shoot) this.planMove(to, now, rt * 0.25, rt * 0.75, true);
            else this.planMove({ x: lerp(this.cursor.x, t.x, 0.4), y: lerp(this.cursor.y, t.y, 0.4) }, now, rt * 0.3, rt, false);
          }
        } else if (this.move) {
          this.move.clickAt = null; // target gone: never click into empty space
        }
        this.advance(now, out);
        break;
      }
      case 'awareness': {
        const key = `${v.round}:${v.phase}`;
        if (key !== this.seenKey) {
          this.seenKey = key;
          if (v.phase === 'show') {
            const sd = lerp(0.16, 0.015, s) * v.map.size;
            this.memory = v.pings.map((p) => ({ x: p.x + sd * 2 * this.noise(), y: p.y + sd * 2 * this.noise() }));
          } else if (v.phase === 'recall') {
            const gap = lerp(700, 300, s);
            this.queue = this.memory.map((p, i) => ({ at: now + 350 + i * gap, p }));
          }
        }
        const next = this.queue[0];
        if (next) {
          const k = 0.25;
          this.cursor = { x: this.cursor.x + (next.p.x - this.cursor.x) * k, y: this.cursor.y + (next.p.y - this.cursor.y) * k };
          out.push({ type: 'move', p: { ...this.cursor } });
        }
        break;
      }
    }
    // Timed clicks (reaction, awareness).
    while (this.queue.length && this.queue[0]!.at <= now) {
      const q = this.queue.shift()!;
      if (v.kind === 'awareness') this.cursor = { ...q.p };
      out.push({ type: 'down', p: v.kind === 'awareness' ? q.p : { ...this.cursor } });
    }
    return out;
  }
}
