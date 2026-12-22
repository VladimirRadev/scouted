import { mulberry32 } from '../core/rng';
import { makeCanvas, PRINT } from './poster';

const COLORS = [PRINT.red, PRINT.pen, PRINT.ink, '#fffaf0', '#e8b13a'];
const PIECES = 170;
export const CONFETTI_MS = 5200;

/** Cut paper thrown from both sides. Position is a pure function of time, so a still frame looks like the live one. */
export function drawConfetti(g: CanvasRenderingContext2D, w: number, h: number, t: number, seed: number): void {
  const rnd = mulberry32(seed);
  const s = Math.sqrt(w * h) / 1000;
  for (let i = 0; i < PIECES; i++) {
    const left = i % 2 === 0;
    const vx = (left ? 1 : -1) * (0.15 + rnd() * 0.75) * w;
    const vy = -(0.7 + rnd() * 0.75) * h;
    const size = s * (9 + rnd() * 16);
    const [spin, tilt, sway, delay] = [rnd() * 9 - 4.5, rnd() * 6.3, rnd() * 6.3, rnd() * 0.25];
    const color = COLORS[Math.floor(rnd() * COLORS.length)]!;
    const round = rnd() < 0.3;
    const a = t / 1000 - delay;
    if (a < 0) continue;
    const drag = (1 - Math.exp(-1.7 * a)) / 1.7; // air stops the throw, then the paper sinks at a steady speed
    const x = (left ? -0.02 : 1.02) * w + vx * drag + Math.sin(sway + a * 2.4) * 22 * s;
    const y = 0.8 * h + vy * drag * 1.5 + 0.34 * h * (a - drag);
    if (y > h + size) continue;
    g.save();
    g.translate(x, y);
    g.rotate(tilt + spin * a);
    g.scale(1, 0.25 + 0.75 * Math.abs(Math.cos(tilt + a * 5)));
    g.globalAlpha = Math.min(1, Math.max(0, (CONFETTI_MS - t) / 700));
    g.fillStyle = color;
    g.beginPath();
    if (round) g.arc(0, 0, size * 0.45, 0, Math.PI * 2);
    else g.rect(-size / 2, -size * 0.32, size, size * 0.64);
    g.fill();
    g.restore();
  }
}

/** Plays once over `host`; the returned function stops it early. */
export function throwConfetti(host: HTMLElement): () => void {
  const [c, g] = makeCanvas(host.clientWidth, host.clientHeight);
  c.className = 'confetti';
  host.appendChild(c);
  const seed = Math.floor(Math.random() * 1e9);
  const t0 = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    const t = now - t0;
    g.clearRect(0, 0, c.width, c.height);
    if (t >= CONFETTI_MS) return c.remove();
    drawConfetti(g, c.width, c.height, t, seed);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    c.remove();
  };
}
