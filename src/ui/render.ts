import type { Arena, DrillKind, DrillView, Vec } from '../core/types';
import { DRILL_INFO } from './text';

export interface FrameState {
  now: number;
  view: DrillView | null;
  kind: DrillKind | null;
  drillIndex: number;
  progress: number;
  /** Attract-screen demo: dim it and hide the HUD. */
  demo: boolean;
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
 * Canvas renderer for the sky backdrop, the five drills, the HUD and hit effects.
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
  private readonly cloud: HTMLCanvasElement;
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
    this.cloud = this.makeCloudSprite();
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
    this.bg = this.makeBackground();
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
    this.flashColor = color;
    this.flashStart = now;
    this.flashUntil = now + ms;
  }

  shake(now: number, ms = 180): void {
    this.shakeUntil = now + ms;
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
    this.drawSky(f.now);

    if (f.view) {
      ctx.save();
      if (f.now < this.shakeUntil) ctx.translate((Math.random() - 0.5) * 8 * this.dpr, (Math.random() - 0.5) * 8 * this.dpr);
      ctx.globalAlpha = f.demo ? 0.3 : 1;
      ctx.translate(this.ox, this.oy);
      ctx.scale(this.scale, this.scale);
      this.drawArenaFrame(f.view.kind === 'reaction');
      this.drawDrill(f.view, f.now);
      this.drawEffects(dt, f.now);
      if (f.cursor) this.drawCursor(f.cursor, f.demo);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(this.ox, this.oy);
      ctx.scale(this.scale, this.scale);
      this.drawEffects(dt, f.now);
      ctx.restore();
    }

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

  // ---------- sky ----------
  private makeBackground(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = Math.max(1, this.w);
    c.height = Math.max(1, this.h);
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, '#030717');
    grad.addColorStop(0.45, '#0b1a3d');
    grad.addColorStop(0.8, '#14306b');
    grad.addColorStop(1, '#1e4a8f');
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    // horizon glow
    const glow = g.createRadialGradient(c.width / 2, c.height * 1.1, 10, c.width / 2, c.height * 1.1, c.height * 0.9);
    glow.addColorStop(0, 'rgba(125, 211, 252, 0.45)');
    glow.addColorStop(1, 'rgba(125, 211, 252, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, c.width, c.height);
    // stars (deterministic)
    let s = 1337;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 180; i++) {
      const x = rnd() * c.width;
      const y = rnd() * c.height * 0.65;
      const r = rnd() * 1.4 * this.dpr + 0.3;
      g.globalAlpha = 0.25 + rnd() * 0.6;
      g.fillStyle = '#e0f2fe';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    return c;
  }

  private makeCloudSprite(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 200;
    const g = c.getContext('2d')!;
    const puffs = [
      [120, 120, 80],
      [200, 95, 95],
      [290, 105, 85],
      [370, 125, 70],
      [250, 140, 90],
      [160, 145, 60],
    ];
    for (const [x, y, r] of puffs) {
      const rg = g.createRadialGradient(x!, y!, 4, x!, y!, r!);
      rg.addColorStop(0, 'rgba(224, 242, 254, 0.55)');
      rg.addColorStop(1, 'rgba(224, 242, 254, 0)');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(x!, y!, r!, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  private drawSky(now: number): void {
    const { ctx } = this;
    if (this.bg) ctx.drawImage(this.bg, 0, 0);
    // two parallax cloud layers drifting left to right
    const layers = [
      { y: 0.72, speed: 0.012, scale: 1.6, alpha: 0.22, n: 4 },
      { y: 0.86, speed: 0.025, scale: 2.4, alpha: 0.3, n: 3 },
    ];
    for (const L of layers) {
      const cw = this.cloud.width * L.scale * this.dpr * 0.6;
      const ch = this.cloud.height * L.scale * this.dpr * 0.6;
      const span = this.w + cw;
      ctx.globalAlpha = L.alpha;
      for (let i = 0; i < L.n; i++) {
        const x = ((now * L.speed * this.dpr + (i * span) / L.n) % span) - cw;
        const y = this.h * L.y - ch / 2 + Math.sin(i * 1.7) * 30 * this.dpr;
        ctx.drawImage(this.cloud, x, y, cw, ch);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawArenaFrame(solid: boolean): void {
    const { ctx } = this;
    const { w, h } = this.arena;
    ctx.save();
    roundRect(ctx, 0, 0, w, h, 26);
    ctx.fillStyle = solid ? 'rgba(5, 11, 31, 0.9)' : 'rgba(5, 11, 31, 0.55)';
    ctx.fill();
    ctx.clip();
    if (!solid) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.06)';
      ctx.lineWidth = 1.5;
      const step = Math.min(w, h) / 9;
      ctx.beginPath();
      for (let x = step; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = step; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    }
    ctx.restore();
    // corner brackets
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 4;
    const L = 40;
    for (const [x, y, dx, dy] of [
      [0, 0, 1, 1],
      [w, 0, -1, 1],
      [0, h, 1, -1],
      [w, h, -1, -1],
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
    const palette: Record<typeof v.phase, [string, string]> = {
      wait: ['#3a0b16', '#160409'],
      go: ['#38bdf8', '#0ea5e9'],
      result: ['#0b1a3d', '#050b1f'],
      early: ['#7f1d1d', '#450a0a'],
      timeout: ['#3f2a0b', '#1c1204'],
    };
    const [a, b] = palette[v.phase];
    ctx.save();
    roundRect(ctx, 0, 0, w, h, 26);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();

    const big = Math.min(w, h) * 0.16;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let title: string;
    let sub = '';
    let color = '#ffffff';
    if (v.phase === 'wait') {
      title = 'WAIT FOR BLUE';
      sub = 'click the moment the screen turns blue';
      color = 'rgba(255, 228, 230, 0.85)';
    } else if (v.phase === 'go') {
      title = 'CLICK!';
      color = '#050b1f';
    } else if (v.phase === 'result') {
      title = `${v.lastMs} ms`;
      sub = reactionWord(v.lastMs ?? 999);
      color = '#e0f2fe';
    } else if (v.phase === 'early') {
      title = 'TOO EARLY';
      sub = '+500 ms penalty';
    } else {
      title = 'TOO SLOW';
      sub = 'counted as 1000 ms';
    }
    ctx.fillStyle = color;
    ctx.font = `900 ${big}px ${DISPLAY_FONT}`;
    // Shrink to fit narrow (portrait) arenas.
    const fit = Math.min(1, (w * 0.88) / Math.max(1, ctx.measureText(title).width));
    const size = big * fit;
    ctx.font = `900 ${size}px ${DISPLAY_FONT}`;
    ctx.fillText(title, w / 2, h / 2 - (sub ? size * 0.25 : 0));
    if (sub) {
      ctx.font = `700 ${big * 0.28}px ${UI_FONT}`;
      const subFit = Math.min(1, (w * 0.9) / Math.max(1, ctx.measureText(sub.toUpperCase()).width));
      ctx.font = `700 ${big * 0.28 * subFit}px ${UI_FONT}`;
      ctx.fillStyle = v.phase === 'result' ? '#7dd3fc' : 'rgba(255,255,255,0.75)';
      ctx.fillText(sub.toUpperCase(), w / 2, h / 2 + big * 0.6);
    }
    // trial dots
    for (let i = 0; i < v.trials; i++) {
      const done = i < v.trial || (i === v.trial && v.phase !== 'wait' && v.phase !== 'go');
      ctx.beginPath();
      ctx.arc(w / 2 + (i - (v.trials - 1) / 2) * 44, h - 60, 12, 0, Math.PI * 2);
      ctx.fillStyle = done ? '#7dd3fc' : 'rgba(255,255,255,0.18)';
      ctx.fill();
    }
  }

  private drawTargetRings(x: number, y: number, r: number, appear: number): void {
    const { ctx } = this;
    const s = 0.6 + 0.4 * easeOutBack(appear);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.shadowColor = 'rgba(56, 189, 248, 0.9)';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.fill();
    ctx.lineWidth = r * 0.14;
    ctx.strokeStyle = '#7dd3fc';
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
    ctx.lineWidth = r * 0.1;
    ctx.strokeStyle = '#e0f2fe';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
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
      ctx.strokeStyle = `rgba(125, 211, 252, ${(i / this.trail.length) * 0.35})`;
      ctx.lineWidth = t.r * 0.5 * (i / this.trail.length);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    const on = v.onTarget;
    ctx.save();
    ctx.shadowColor = on ? 'rgba(74, 222, 128, 0.95)' : 'rgba(251, 146, 60, 0.7)';
    ctx.shadowBlur = on ? 36 : 16;
    const g = ctx.createRadialGradient(t.x, t.y, 2, t.x, t.y, t.r);
    g.addColorStop(0, on ? '#dcfce7' : '#fff7ed');
    g.addColorStop(1, on ? 'rgba(74, 222, 128, 0.35)' : 'rgba(251, 146, 60, 0.25)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = on ? '#4ade80' : '#fb923c';
    ctx.stroke();
    ctx.restore();
    if (v.grace) {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.font = `800 ${t.r * 0.42}px ${UI_FONT}`;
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
    ctx.strokeStyle = t.hostile ? 'rgba(255, 90, 78, 0.85)' : 'rgba(34, 211, 238, 0.85)';
    ctx.stroke();
    ctx.restore();
  }

  private drawAwareness(v: Extract<DrillView, { kind: 'awareness' }>, now: number): void {
    const { ctx } = this;
    const { x, y, size } = v.map;
    ctx.save();
    roundRect(ctx, x, y, size, size, 22);
    ctx.fillStyle = '#071a2e';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.6)';
    ctx.stroke();
    ctx.clip();
    // grid
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.08)';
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
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.28)';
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
      ctx.fillStyle = 'rgba(30, 64, 120, 0.85)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
      ctx.stroke();
    }
    ctx.restore();

    // pings
    for (const p of v.pings) {
      const pulse = (now % 700) / 700;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 18 + pulse * 46, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 90, 78, ${1 - pulse})`;
      ctx.lineWidth = 4;
      ctx.stroke();
      diamond(ctx, p.x, p.y, 20, '#ff5a4e');
    }
    // placed marks and reveal lines
    if (v.phase === 'reveal') {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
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
    for (const m of v.placed) cross(ctx, m.x, m.y, 18, '#7dd3fc');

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
    ctx.fillStyle = v.phase === 'recall' ? '#fbbf24' : '#e0f2fe';
    ctx.font = `900 ${size * 0.05}px ${UI_FONT}`;
    ctx.fillText(cap, x + size / 2, y - size * 0.04);
  }

  private drawCursor(p: Vec, demo: boolean): void {
    const { ctx } = this;
    const r = 16;
    ctx.save();
    ctx.globalAlpha = demo ? 0.9 : 1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4;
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
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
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
      ctx.font = `900 40px ${UI_FONT}`;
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
      ctx.font = `800 ${13 * d}px ${UI_FONT}`;
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(`${f.drillIndex + 1}/5`, 16 * d, 24 * d);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${20 * d}px ${DISPLAY_FONT}`;
      ctx.fillText(info.title, this.w / 2, 24 * d);
      ctx.font = `800 ${12 * d}px ${UI_FONT}`;
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(hudStat(f.view), this.w / 2, 48 * d);
    } else {
      const y = 40 * d;
      ctx.font = `800 ${14 * d}px ${UI_FONT}`;
      ctx.fillStyle = '#7dd3fc';
      ctx.textAlign = 'left';
      ctx.fillText(`DRILL ${f.drillIndex + 1}/5`, 22 * d, y);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.min(30 * d, this.w / 18)}px ${DISPLAY_FONT}`;
      ctx.fillText(info.title, this.w / 2, y);
      ctx.textAlign = 'right';
      ctx.font = `800 ${14 * d}px ${UI_FONT}`;
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(hudStat(f.view), this.w - 22 * d, y);
    }
    // progress
    const bw = this.w - 44 * d;
    ctx.fillStyle = 'rgba(125, 211, 252, 0.15)';
    roundRect(ctx, 22 * d, 64 * d, bw, 6 * d, 3 * d);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    roundRect(ctx, 22 * d, 64 * d, Math.max(6 * d, bw * Math.min(1, f.progress)), 6 * d, 3 * d);
    ctx.fill();
    ctx.textBaseline = 'alphabetic';
  }
}

export const DISPLAY_FONT = "'Segoe UI Black', 'Arial Black', 'Segoe UI', system-ui, sans-serif";
export const UI_FONT = "'Segoe UI', system-ui, -apple-system, Roboto, Arial, sans-serif";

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
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffffff';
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
  ctx.shadowColor = 'rgba(255, 90, 78, 0.9)';
  ctx.shadowBlur = 22;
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
  ctx.fillStyle = '#ff5a4e';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffd0cc';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = '#2a0606';
  ctx.fill();
  ctx.restore();
}

/** Ally: a round cyan shield with a white check. */
export function drawAlly(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.save();
  ctx.shadowColor = 'rgba(34, 211, 238, 0.9)';
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = r * 0.16;
  ctx.strokeStyle = '#22d3ee';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, 0);
  ctx.lineTo(-r * 0.1, r * 0.32);
  ctx.lineTo(r * 0.45, -r * 0.32);
  ctx.lineWidth = r * 0.18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}
