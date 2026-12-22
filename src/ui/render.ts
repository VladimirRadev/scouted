import type { Arena, DrillKind, DrillView, Vec } from '../core/types';
import { drawDesk, drawPaper, makeCanvas, PRINT, TEXT, WIDE } from './poster';
import { DRILL_INFO } from './text';

export interface FrameState {
  now: number;
  view: DrillView | null;
  kind: DrillKind | null;
  drillIndex: number;
  progress: number;
  cursor: Vec | null;
  hud: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
}

const MAX_PARTICLES = 240;
const MAX_FLOATERS = 24;
const HUD_CSS = 76;
/** Room for the paper's shadow, in arena units. */
const SHEET_EDGE = 40;

/** Island layout of the original minimap (fractions of the map square). */
const ISLANDS: { x: number; y: number; w: number; h: number }[] = [
  { x: 0.06, y: 0.68, w: 0.26, h: 0.26 },
  { x: 0.68, y: 0.06, w: 0.26, h: 0.26 },
  { x: 0.38, y: 0.38, w: 0.24, h: 0.24 },
  { x: 0.1, y: 0.1, w: 0.2, h: 0.18 },
  { x: 0.7, y: 0.72, w: 0.2, h: 0.18 },
  { x: 0.42, y: 0.08, w: 0.14, h: 0.12 },
  { x: 0.44, y: 0.8, w: 0.14, h: 0.12 },
];
const BRIDGES: [number, number][] = [
  [0, 2],
  [2, 1],
  [3, 2],
  [2, 4],
  [3, 5],
  [5, 1],
  [0, 6],
  [6, 4],
  [0, 3],
  [1, 4],
];

/**
 * Canvas renderer for the desk, the five drills printed on a sheet of paper, the HUD and hit effects.
 * Drills work in arena units; this class owns the arena -> pixel transform and its inverse for input.
 */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private left = 0;
  private top = 0;
  private w = 0;
  private h = 0;
  private arena: Arena = { w: 1600, h: 900 };
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private bg: HTMLCanvasElement | null = null;
  /** The sheet of paper the drills are printed on. */
  private sheet: HTMLCanvasElement | null = null;
  /** Reduced motion: no shake, no flash, no flying bits. */
  calm = false;
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private flashColor = '';
  private flashUntil = 0;
  private flashStart = 0;
  private shakeUntil = 0;
  private trail: Vec[] = [];
  private trailKind: DrillKind | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Size the pixel buffer from the element's real box so drawing and input mapping always agree.
    const box = this.canvas.getBoundingClientRect();
    this.left = box.left;
    this.top = box.top;
    this.w = Math.max(1, Math.floor((box.width || window.innerWidth) * this.dpr));
    this.h = Math.max(1, Math.floor((box.height || window.innerHeight) * this.dpr));
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    const [bg, g] = makeCanvas(this.w, this.h);
    drawDesk(g, this.w, this.h);
    this.bg = bg;
    this.layout();
  }

  setArena(arena: Arena): void {
    this.arena = arena;
    this.layout();
  }

  private layout(): void {
    const hud = HUD_CSS * this.dpr;
    const m = 14 * this.dpr;
    const availW = this.w - 2 * m;
    const availH = this.h - hud - 2 * m;
    this.scale = Math.max(0.05, Math.min(availW / this.arena.w, availH / this.arena.h));
    this.ox = (this.w - this.arena.w * this.scale) / 2;
    this.oy = hud + m + (availH - this.arena.h * this.scale) / 2;
    // The sheet with its shadow is drawn once per layout, not per frame.
    const [paper, p] = makeCanvas(this.arena.w * this.scale, this.arena.h * this.scale);
    drawPaper(p, paper.width, paper.height);
    const edge = SHEET_EDGE * this.scale;
    const [sheet, g] = makeCanvas(paper.width + 2 * edge, paper.height + 2 * edge);
    g.shadowColor = 'rgba(60, 38, 8, 0.5)';
    g.shadowBlur = edge * 0.6;
    g.shadowOffsetY = edge * 0.2;
    g.drawImage(paper, edge, edge);
    this.sheet = sheet;
  }

  /** Arena units -> client (CSS pixel) coordinates; the inverse of toArena (used by the input test). */
  toClient(p: Vec): Vec {
    const sx = Math.max(1, this.canvas.clientWidth || this.w / this.dpr) / this.w;
    const sy = Math.max(1, this.canvas.clientHeight || this.h / this.dpr) / this.h;
    return { x: this.left + (p.x * this.scale + this.ox) * sx, y: this.top + (p.y * this.scale + this.oy) * sy };
  }

  /** Client (CSS pixel) coordinates -> arena units. */
  toArena(clientX: number, clientY: number): Vec {
    const x = (clientX - this.left) * (this.w / Math.max(1, this.canvas.clientWidth || this.w / this.dpr));
    const y = (clientY - this.top) * (this.h / Math.max(1, this.canvas.clientHeight || this.h / this.dpr));
    return { x: (x - this.ox) / this.scale, y: (y - this.oy) / this.scale };
  }

  // ---------- effects ----------
  burst(p: Vec, color: string, count = 18, speed = 1): void {
    if (this.calm) return;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const v = (120 + Math.random() * 420) * speed;
      this.particles.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0,
        max: 380 + Math.random() * 380,
        color,
        size: 3 + Math.random() * 5,
      });
    }
  }

  float(p: Vec, text: string, color: string, now: number): void {
    if (this.floaters.length >= MAX_FLOATERS) this.floaters.shift();
    this.floaters.push({ x: p.x, y: p.y, text, color, born: now });
  }

  flash(color: string, now: number, ms = 220): void {
    if (this.calm) return;
    this.flashColor = color;
    this.flashStart = now;
    this.flashUntil = now + ms;
  }

  shake(now: number, ms = 180): void {
    if (!this.calm) this.shakeUntil = now + ms;
  }

  clearEffects(): void {
    this.particles.length = 0;
    this.floaters.length = 0;
    this.trail.length = 0;
  }

  // ---------- frame ----------
  private lastNow = 0;

  draw(f: FrameState): void {
    const { ctx } = this;
    const dt = Math.min(64, Math.max(0, f.now - this.lastNow));
    this.lastNow = f.now;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.bg) ctx.drawImage(this.bg, 0, 0);

    ctx.save();
    if (f.now < this.shakeUntil) ctx.translate((Math.random() - 0.5) * 8 * this.dpr, (Math.random() - 0.5) * 8 * this.dpr);
    ctx.translate(this.ox, this.oy);
    ctx.scale(this.scale, this.scale);
    if (f.view) {
      this.drawArenaFrame();
      this.drawDrill(f.view, f.now);
    }
    this.drawEffects(dt, f.now);
    if (f.view && f.cursor) this.drawCursor(f.cursor);
    ctx.restore();

    if (f.hud && f.kind) this.drawHud(f);

    if (f.now < this.flashUntil) {
      const t = 1 - (f.now - this.flashStart) / (this.flashUntil - this.flashStart);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.45 * t;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, this.w, this.h);
      ctx.globalAlpha = 1;
    }
  }

  private drawArenaFrame(): void {
    const { ctx } = this;
    const { w, h } = this.arena;
    if (this.sheet) ctx.drawImage(this.sheet, -SHEET_EDGE, -SHEET_EDGE, w + 2 * SHEET_EDGE, h + 2 * SHEET_EDGE);
    // printed corner marks
    ctx.strokeStyle = PRINT.ink;
    ctx.lineWidth = 5;
    const L = 44;
    const m = 22;
    for (const [x, y, dx, dy] of [
      [m, m, 1, 1],
      [w - m, m, -1, 1],
      [m, h - m, 1, -1],
      [w - m, h - m, -1, -1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(x, y + dy * L);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * L, y);
      ctx.stroke();
    }
  }

  // ---------- drills ----------
  private drawDrill(v: DrillView, now: number): void {
    if (this.trailKind !== v.kind) {
      this.trail.length = 0;
      this.trailKind = v.kind;
    }
    switch (v.kind) {
      case 'reaction':
        return this.drawReaction(v);
      case 'flick':
        return this.drawTargetRings(v.target.x, v.target.y, v.target.r, Math.min(1, (now - v.target.bornAt) / 120));
      case 'tracking':
        return this.drawTracking(v);
      case 'decision':
        return this.drawDecision(v, now);
      case 'awareness':
        return this.drawAwareness(v, now);
    }
  }

  private drawReaction(v: Extract<DrillView, { kind: 'reaction' }>): void {
    const { ctx } = this;
    const { w, h } = this.arena;
    // Waiting is paper, "go" floods the sheet with blue ink: a change of brightness, not only of colour.
    const fill: Partial<Record<typeof v.phase, string>> = { go: PRINT.pen, early: PRINT.red, timeout: PRINT.faded };
    const flood = fill[v.phase];
    if (flood) {
      ctx.fillStyle = flood;
      ctx.fillRect(0, 0, w, h);
    }

    const big = Math.min(w, h) * 0.16;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let title: string;
    let sub = '';
    const color = flood ? PRINT.paper : PRINT.ink;
    if (v.phase === 'wait') {
      title = 'WAIT FOR BLUE';
      sub = 'click the moment the screen turns blue';
    } else if (v.phase === 'go') {
      title = 'CLICK!';
    } else if (v.phase === 'result') {
      title = `${v.lastMs} MS`;
      sub = reactionWord(v.lastMs ?? 999);
    } else if (v.phase === 'early') {
      title = 'TOO EARLY';
      sub = '+500 ms penalty';
    } else {
      title = 'TOO SLOW';
      sub = 'counted as 1000 ms';
    }
    ctx.fillStyle = color;
    ctx.font = `900 ${big}px ${WIDE}`;
    // Shrink to fit narrow (portrait) arenas.
    const fit = Math.min(1, (w * 0.88) / Math.max(1, ctx.measureText(title).width));
    const size = big * fit;
    ctx.font = `900 ${size}px ${WIDE}`;
    ctx.fillText(title, w / 2, h / 2 - (sub ? size * 0.25 : 0));
    if (sub) {
      ctx.font = `700 ${big * 0.28}px ${TEXT}`;
      const subFit = Math.min(1, (w * 0.9) / Math.max(1, ctx.measureText(sub.toUpperCase()).width));
      ctx.font = `700 ${big * 0.28 * subFit}px ${TEXT}`;
      ctx.fillText(sub.toUpperCase(), w / 2, h / 2 + big * 0.6);
    }
    // trial dots
    for (let i = 0; i < v.trials; i++) {
      const done = i < v.trial || (i === v.trial && v.phase !== 'wait' && v.phase !== 'go');
      ctx.beginPath();
      ctx.arc(w / 2 + (i - (v.trials - 1) / 2) * 44, h - 60, 12, 0, Math.PI * 2);
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      if (done) ctx.fill();
      ctx.stroke();
    }
  }

  private drawTargetRings(x: number, y: number, r: number, appear: number): void {
    const { ctx } = this;
    const s = 0.6 + 0.4 * easeOutBack(appear);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    for (const [k, color] of [
      [1.08, PRINT.ink],
      [1, PRINT.red],
      [0.72, '#fffaf0'],
      [0.46, PRINT.red],
      [0.17, '#fffaf0'],
    ] as const) {
      ctx.beginPath();
      ctx.arc(0, 0, r * k, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTracking(v: Extract<DrillView, { kind: 'tracking' }>): void {
    const { ctx } = this;
    const t = v.target;
    this.trail.push({ x: t.x, y: t.y });
    if (this.trail.length > 40) this.trail.shift();
    ctx.lineCap = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1]!;
      const b = this.trail[i]!;
      ctx.strokeStyle = `rgba(30, 63, 158, ${(i / this.trail.length) * 0.4})`;
      ctx.lineWidth = t.r * 0.5 * (i / this.trail.length);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Locked on = solid blue ink; off target = an empty red ring. Shape and colour both change.
    const on = v.onTarget;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fillStyle = on ? PRINT.pen : '#fffaf0';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = on ? PRINT.ink : PRINT.red;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = on ? '#fffaf0' : PRINT.red;
    ctx.fill();
    if (v.grace) {
      ctx.fillStyle = PRINT.ink;
      ctx.font = `800 ${t.r * 0.42}px ${TEXT}`;
      ctx.textAlign = 'center';
      ctx.fillText('LOCK ON', t.x, t.y - t.r - 18);
    }
  }

  private drawDecision(v: Extract<DrillView, { kind: 'decision' }>, now: number): void {
    const t = v.target;
    if (!t) return;
    const { ctx } = this;
    const age = now - t.bornAt;
    const appear = Math.min(1, age / 90);
    const left = Math.max(0, 1 - age / t.lifeMs);
    ctx.save();
    ctx.translate(t.x, t.y);
    const s = 0.7 + 0.3 * easeOutBack(appear);
    ctx.scale(s, s);
    if (t.hostile) drawHostile(ctx, t.r);
    else drawAlly(ctx, t.r);
    // life ring
    ctx.beginPath();
    ctx.arc(0, 0, t.r * 1.32, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = PRINT.ink;
    ctx.stroke();
    ctx.restore();
  }

  private drawAwareness(v: Extract<DrillView, { kind: 'awareness' }>, now: number): void {
    const { ctx } = this;
    const { x, y, size } = v.map;
    ctx.save();
    roundRect(ctx, x, y, size, size, 22);
    ctx.fillStyle = '#e8dcc0';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = PRINT.ink;
    ctx.stroke();
    ctx.clip();
    // grid
    ctx.strokeStyle = 'rgba(23, 22, 26, 0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      ctx.moveTo(x + (i * size) / 8, y);
      ctx.lineTo(x + (i * size) / 8, y + size);
      ctx.moveTo(x, y + (i * size) / 8);
      ctx.lineTo(x + size, y + (i * size) / 8);
    }
    ctx.stroke();
    // bridges, then islands
    const centre = (i: number) => {
      const isl = ISLANDS[i]!;
      return { x: x + (isl.x + isl.w / 2) * size, y: y + (isl.y + isl.h / 2) * size };
    };
    ctx.strokeStyle = 'rgba(23, 22, 26, 0.4)';
    ctx.lineWidth = size * 0.018;
    ctx.setLineDash([size * 0.02, size * 0.015]);
    for (const [a, b] of BRIDGES) {
      const p = centre(a);
      const q = centre(b);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const isl of ISLANDS) {
      roundRect(ctx, x + isl.x * size, y + isl.y * size, isl.w * size, isl.h * size, size * 0.04);
      ctx.fillStyle = '#cdb88c';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = PRINT.ink;
      ctx.stroke();
    }
    ctx.restore();

    // pings
    for (const p of v.pings) {
      const pulse = (now % 700) / 700;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 18 + pulse * 46, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(196, 35, 29, ${1 - pulse})`;
      ctx.lineWidth = 4;
      ctx.stroke();
      diamond(ctx, p.x, p.y, 22, PRINT.red);
    }
    // placed marks and reveal lines
    if (v.phase === 'reveal') {
      ctx.strokeStyle = PRINT.ink;
      ctx.lineWidth = 3;
      for (const m of v.placed) {
        let best: Vec | null = null;
        let bd = Infinity;
        for (const p of v.pings) {
          const d = Math.hypot(p.x - m.x, p.y - m.y);
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
        if (best) {
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(best.x, best.y);
          ctx.stroke();
        }
      }
    }
    for (const m of v.placed) cross(ctx, m.x, m.y, 20, PRINT.pen);

    // caption under/over the map
    const cap =
      v.phase === 'ready'
        ? 'WATCH THE MINIMAP'
        : v.phase === 'show'
          ? 'ENEMIES SPOTTED!'
          : v.phase === 'recall'
            ? `WHERE WERE THEY? TAP ${v.count} SPOTS  (${v.placed.length}/${v.count})`
            : 'RESULT';
    ctx.textAlign = 'center';
    ctx.fillStyle = v.phase === 'recall' ? PRINT.red : PRINT.ink;
    ctx.font = `900 ${size * 0.05}px ${TEXT}`;
    ctx.fillText(cap, x + size / 2, y - size * 0.04);
  }

  private drawCursor(p: Vec): void {
    const { ctx } = this;
    const r = 16;
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.moveTo(p.x - r - 10, p.y);
    ctx.lineTo(p.x - r + 6, p.y);
    ctx.moveTo(p.x + r - 6, p.y);
    ctx.lineTo(p.x + r + 10, p.y);
    ctx.moveTo(p.x, p.y - r - 10);
    ctx.lineTo(p.x, p.y - r + 6);
    ctx.moveTo(p.x, p.y + r - 6);
    ctx.lineTo(p.x, p.y + r + 10);
    // light halo under dark lines: visible on paper, on ink and on targets
    ctx.strokeStyle = '#fffaf0';
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = PRINT.ink;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = PRINT.ink;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawEffects(dt: number, now: number): void {
    const { ctx } = this;
    const k = dt / 1000;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life += dt;
      if (p.life >= p.max) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * k;
      p.y += p.vy * k;
      p.vx *= 0.93;
      p.vy = p.vy * 0.93 + 380 * k;
      ctx.globalAlpha = 1 - p.life / p.max;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i]!;
      const age = now - f.born;
      if (age > 900 || age < 0) {
        this.floaters.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = 1 - age / 900;
      ctx.fillStyle = f.color;
      ctx.font = `900 40px ${TEXT}`;
      ctx.fillText(f.text, f.x, f.y - 50 - age * 0.08);
    }
    ctx.globalAlpha = 1;
  }

  private drawHud(f: FrameState): void {
    const { ctx } = this;
    const d = this.dpr;
    const kind = f.kind!;
    const info = DRILL_INFO[kind];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.textBaseline = 'middle';
    const compact = this.w / d < 760;
    if (compact) {
      // Phones: title line with the drill number, stats on their own line below.
      ctx.textAlign = 'left';
      ctx.font = `800 ${13 * d}px ${TEXT}`;
      ctx.fillStyle = PRINT.ink;
      ctx.fillText(`${f.drillIndex + 1}/5`, 16 * d, 24 * d);
      ctx.textAlign = 'center';
      ctx.fillStyle = PRINT.ink;
      ctx.font = `900 ${20 * d}px ${WIDE}`;
      ctx.fillText(info.title, this.w / 2, 24 * d);
      ctx.font = `800 ${12 * d}px ${TEXT}`;
      ctx.fillStyle = PRINT.ink;
      ctx.fillText(hudStat(f.view), this.w / 2, 48 * d);
    } else {
      const y = 40 * d;
      ctx.font = `800 ${20 * d}px ${TEXT}`;
      ctx.fillStyle = PRINT.ink;
      ctx.textAlign = 'left';
      ctx.fillText(`DRILL ${f.drillIndex + 1}/5`, 22 * d, y);
      ctx.textAlign = 'center';
      ctx.fillStyle = PRINT.ink;
      ctx.font = `900 ${Math.min(30 * d, this.w / 18)}px ${WIDE}`;
      ctx.fillText(info.title, this.w / 2, y);
      ctx.textAlign = 'right';
      ctx.font = `800 ${20 * d}px ${TEXT}`;
      ctx.fillStyle = PRINT.ink;
      ctx.fillText(hudStat(f.view), this.w - 22 * d, y);
    }
    // progress
    const bw = this.w - 44 * d;
    ctx.fillStyle = 'rgba(23, 22, 26, 0.18)';
    roundRect(ctx, 22 * d, 64 * d, bw, 6 * d, 3 * d);
    ctx.fill();
    ctx.fillStyle = PRINT.red;
    roundRect(ctx, 22 * d, 64 * d, Math.max(6 * d, bw * Math.min(1, f.progress)), 6 * d, 3 * d);
    ctx.fill();
    ctx.textBaseline = 'alphabetic';
  }
}

function hudStat(v: DrillView | null): string {
  if (!v) return '';
  switch (v.kind) {
    case 'reaction':
      return `TRIAL ${v.trial + 1}/${v.trials}`;
    case 'flick':
      return `HITS ${v.hits}  ·  ${Math.ceil(v.timeLeftMs / 1000)}s`;
    case 'tracking':
      return `ON TARGET ${Math.round(v.ratio * 100)}%  ·  ${Math.ceil(v.timeLeftMs / 1000)}s`;
    case 'decision':
      return `DOWN ${v.hits}  ·  FF ${v.friendlyFire}  ·  ${Math.ceil(v.timeLeftMs / 1000)}s`;
    case 'awareness':
      return `ROUND ${v.round + 1}/${v.rounds}`;
  }
}

export function reactionWord(ms: number): string {
  if (ms < 200) return 'elite';
  if (ms < 250) return 'pro speed';
  if (ms < 310) return 'sharp';
  if (ms < 400) return 'solid';
  return 'warming up';
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PRINT.ink;
  ctx.stroke();
}

function cross(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r, y - r);
  ctx.lineTo(x + r, y + r);
  ctx.moveTo(x + r, y - r);
  ctx.lineTo(x - r, y + r);
  ctx.stroke();
}

/** Hostile: a red eight-point spike with a dark core. Shape and colour both differ from allies. */
export function drawHostile(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    const rr = i % 2 === 0 ? r * 1.12 : r * 0.62;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = PRINT.red;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = PRINT.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = PRINT.ink;
  ctx.fill();
  ctx.restore();
}

/** Ally: a round blue shield with a light check. */
export function drawAlly(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = PRINT.pen;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = PRINT.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, 0);
  ctx.lineTo(-r * 0.1, r * 0.32);
  ctx.lineTo(r * 0.45, -r * 0.32);
  ctx.lineWidth = r * 0.18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fffaf0';
  ctx.stroke();
  ctx.restore();
}
